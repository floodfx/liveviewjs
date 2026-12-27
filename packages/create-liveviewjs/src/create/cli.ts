#!/usr/bin/env node

import inquirer from "inquirer";
import meow from "meow";
import * as path from "path";
import { createApp, SUPPORTED_RUNTIMES, TargetRuntime } from ".";

const help = `
  Usage:
    $ npx create-liveviewjs [flags...] [<dir>]

  If <dir> is not provided up front you will be prompted for it (interactive TTY only).

  Flags:
    --runtime, -r <node|bun|workerd|wasm>  Target runtime (default: node)
    --install / --no-install               Run npm install after scaffolding
    --help, -h                             Show this help message
    --version, -v                          Show the version of this script
`;

run().then(
  () => {
    process.exit(0);
  },
  (error) => {
    console.error(error);
    process.exit(1);
  }
);

async function run() {
  const { input, flags, showHelp, showVersion } = meow(help, {
    flags: {
      runtime: { type: "string", alias: "r" },
      install: { type: "boolean" },
      help: { type: "boolean", default: false, alias: "h" },
      version: { type: "boolean", default: false, alias: "v" },
    },
  });

  if (flags.help) showHelp();
  if (flags.version) showVersion();

  const isTTY = Boolean(process.stdin.isTTY);
  const rawArgs = process.argv.slice(2);
  const hasExplicitInstallFlag =
    rawArgs.includes("--install") || rawArgs.includes("--no-install");
  const hasExplicitRuntimeFlag =
    flags.runtime !== undefined && flags.runtime !== "";

  console.log("⏩ Welcome to LiveViewJS! Let's get you set up with a new project.");
  console.log();

  let targetDir = input[0];
  if (!targetDir) {
    if (isTTY) {
      const answer = await inquirer.prompt<{ dir: string }>([
        {
          type: "input",
          name: "dir",
          message: "Where would you like to create your LiveViewJS app?",
          default: "./my-liveviewjs-app",
        },
      ]);
      targetDir = answer.dir;
    } else {
      targetDir = "./my-liveviewjs-app";
    }
  }
  const projectDir = path.resolve(process.cwd(), targetDir);

  let runtime: TargetRuntime = "node";
  if (hasExplicitRuntimeFlag) {
    if (!SUPPORTED_RUNTIMES.includes(flags.runtime as TargetRuntime)) {
      throw new Error(
        `Invalid --runtime "${flags.runtime}". Choose one of: ${SUPPORTED_RUNTIMES.join(", ")}`
      );
    }
    runtime = flags.runtime as TargetRuntime;
  } else if (isTTY) {
    const answer = await inquirer.prompt<{ runtime: TargetRuntime }>([
      {
        type: "list",
        name: "runtime",
        message: "Which runtime are you targeting?",
        choices: [
          { name: "Node.js", value: "node" },
          { name: "Bun", value: "bun" },
          { name: "Cloudflare Workers (workerd)", value: "workerd" },
          { name: "Browser Web Worker / Static (wasm)", value: "wasm" },
        ],
        default: "node",
      },
    ]);
    runtime = answer.runtime;
  }

  let install = false;
  if (hasExplicitInstallFlag) {
    install = Boolean(flags.install);
  } else if (isTTY) {
    const answer = await inquirer.prompt<{ install: boolean }>([
      {
        name: "install",
        type: "confirm",
        message: "Do you want us to run `npm install`?",
        default: true,
      },
    ]);
    install = answer.install;
  }

  await createApp({
    projectDir,
    runtime,
    install,
  });
}
