import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const setupSource = await readFile(new URL("../setup.js", import.meta.url), "utf8");

const createOriginalDefineExports = () => (exports, definition) => {
	for (const key in definition) {
		Object.defineProperty(exports, key, { enumerable: true, get: definition[key] });
	}
};

const loadWrappedFactory = async (factory) => {
	const context = vm.createContext({ console: { log() {} } });
	vm.runInContext("globalThis.window = globalThis;", context);
	vm.runInContext(setupSource, context);
	await new Promise((resolve) => setImmediate(resolve));

	const chunkArray = [];
	chunkArray.push = (chunk) => {
		chunkArray[chunkArray.length] = chunk;
	};
	context.webpackChunk_twitter_responsive_web = chunkArray;
	await new Promise((resolve) => setImmediate(resolve));

	const modules = { test: factory };
	chunkArray.push([[], modules]);
	return modules.test;
};

const invokeFactory = async (factory) => {
	const wrapped = await loadWrappedFactory(factory);
	const require = { d: createOriginalDefineExports() };
	const module = { exports: {} };
	wrapped(module, module.exports, require);
	return { module, require };
};

test("defines exports from an array definition with getters", async () => {
	const { module } = await invokeFactory((module, _exports, require) => {
		require.d(module.exports, ["getPlaceholder", () => 42]);
	});
	assert.equal(module.exports.getPlaceholder, 42);
});

test("preserves object export definitions with getters", async () => {
	const { module } = await invokeFactory((module, _exports, require) => {
		require.d(module.exports, { getPlaceholder: () => 42 });
	});
	assert.equal(module.exports.getPlaceholder, 42);
});

test("defines exports from an array definition with direct values", async () => {
	const { module } = await invokeFactory((module, _exports, require) => {
		require.d(module.exports, ["placeholder", undefined, 42]);
	});
	assert.equal(module.exports.placeholder, 42);
});

test("restores require.d when the wrapped factory throws", async () => {
	const wrapped = await loadWrappedFactory((module, _exports, require) => {
		require.d(module.exports, { value: () => 1 });
		throw new Error("factory failed");
	});
	const originalD = createOriginalDefineExports();
	const require = { d: originalD };
	assert.throws(() => wrapped({ exports: {} }, {}, require), /factory failed/);
	assert.equal(require.d, originalD);
});

test("consumes direct values for existing keys", async () => {
	const { module } = await invokeFactory((module, _exports, require) => {
		require.d(module.exports, { placeholder: () => 1 });
		require.d(module.exports, ["placeholder", undefined, 0, "getPlaceholder", () => 42]);
	});
	assert.equal(module.exports.placeholder, 1);
	assert.equal(module.exports.getPlaceholder, 42);
});
