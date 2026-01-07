import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

const IN = "src";
const OUT = "dist";

function main() {
	const modules = fs.readdirSync(IN).filter((module) => module.endsWith(".bc"));
	const items = modules.map((module) => {
		const code = fs.readFileSync(path.join(IN, module), { encoding: "utf8" });
		const lines = code.split("\n");

		return [module, lines];
	});
	const dependencies = getDependencies(items);
	const orderedModules = resolveModulesOrder(dependencies);
	const fullCode = concatenateCode(orderedModules, items);
	const engineConstants = getEngineConstants();
	saveDist([engineConstants, fullCode].join("\n\n"));
}

main();

function getDependencies(items) {
	const dependencies = {};

	for (const [module, lines] of items) {
		const includes = lines
			.filter((line) => line.startsWith("#require "))
			.map((line) => line.replace("#require ", ""));

		dependencies[module] = includes;
	}

	return dependencies;
}

function resolveModulesOrder(dependencies) {
	const ordered = [];
	const visited = new Set();
	const visiting = new Set(); // To detect cycles

	function visit(node) {
		if (visiting.has(node)) {
			throw new Error(`Circular dependency detected: ${node}`);
		}

		if (visited.has(node)) return;

		visiting.add(node);

		const edges = dependencies[node] || [];
		for (const dep of edges) {
			if (!dependencies[dep]) {
				console.warn(
					`Warning: ${node} depends on ${dep}, but ${dep} does not exist.`,
				);
				continue;
			}
			visit(dep);
		}

		visiting.delete(node);
		visited.add(node);
		ordered.push(node);
	}

	for (const module in dependencies) {
		visit(module);
	}

	return ordered;
}

function concatenateCode(orderedModules, items) {
	const moduleToLines = Object.fromEntries(items);

	const fullCode = orderedModules
		.map((module) =>
			[
				`# Source: src/${module}`,
				...moduleToLines[module].filter((line) => !line.startsWith("#")),
			].join("\n"),
		)
		.join("\n\n");

	return fullCode;
}

function getEngineConstants() {
	const constant = execSync(`echo "limits" | bc`)
		.toString("utf8")
		.trim()
		.split("\n")
		.filter((line) => /bc_[a-z_]+/i.test(line))
		.map((line) => {
			const [key, val] = line.split(/\s+=\s+/);

			return `const_${key.trim().toLowerCase().replace(/\s+/g, "_")} = ${val.trim()}`;
		});

	return (
		"# Environment constants, generated via 'limits' command\n\n" +
		constant.join("\n") +
		"\n"
	);
}

function saveDist(code) {
	if (!fs.existsSync(OUT)) {
		fs.mkdirSync(OUT);
	}

	fs.writeFileSync(path.join(OUT, "std.bc"), code);
}
