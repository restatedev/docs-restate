import * as restate from "@restatedev/restate-sdk-gen";
import {agent, asyncTool, Conversation} from "@restatedev/agentlib";
import {z} from "zod";
import {model} from "./model.js";

// <start_provider>
/** Identifies a sandbox at your provider. Extend it with what your provider needs, such as a compute ID. */
export type SandboxRef = {id: string};

export interface SandboxProvider {
  /** Creates a sandbox. A retry after a failure must reuse a sandbox that the failed attempt created. */
  provision(key: string): Promise<SandboxRef>;
  /** Starts compute for the sandbox's files, or reuses compute that still runs. */
  resume(ref: SandboxRef): Promise<SandboxRef>;
  /** Stops the compute and keeps the files. */
  suspend(ref: SandboxRef): Promise<SandboxRef>;
  /** Deletes the sandbox and its files. */
  destroy(ref: SandboxRef): Promise<void>;
  /** Builds a client for the sandbox, without I/O. */
  connect(ref: SandboxRef): SandboxClient;
}

export interface SandboxClient {
  readFile(path: string): Promise<string>;
  writeFile(path: string, content: string): Promise<void>;
  exec(command: string): Promise<{exitCode: number; output: string}>;
}
// <end_provider>

// Stands in for your provider, such as Modal: keeps each sandbox's files in memory
export const lifecycle: string[] = [];
const storage = new Map<string, Map<string, string>>();
const provider: SandboxProvider = {
  async provision(key) {
    lifecycle.push(`provision ${key}`);
    storage.set(key, new Map());
    return {id: key};
  },
  async resume(ref) {
    lifecycle.push(`resume ${ref.id}`);
    return ref;
  },
  async suspend(ref) {
    lifecycle.push(`suspend ${ref.id}`);
    return ref;
  },
  async destroy(ref) {
    lifecycle.push(`destroy ${ref.id}`);
    storage.delete(ref.id);
  },
  connect(ref) {
    const files = () => storage.get(ref.id)!;
    return {
      async readFile(path) {
        const content = files().get(path);
        if (content === undefined) throw new Error(`${path} does not exist`);
        return content;
      },
      async writeFile(path, content) {
        files().set(path, content);
      },
      async exec(command) {
        return {exitCode: 0, output: `ran ${command}`};
      },
    };
  },
};

// <start_session>
type SandboxContext = {sandbox: SandboxClient};

const coder = agent<SandboxContext>({
  model,
  instructions: "You are a coding agent. Work in the sandbox, where your files stay between requests.",
  tools: {
    readFile: asyncTool({
      description: "Read a file in the sandbox.",
      input: z.object({path: z.string()}),
      execute: ({path}, {context}) => context.sandbox.readFile(path),
    }),
    writeFile: asyncTool({
      description: "Create or replace a file in the sandbox.",
      input: z.object({path: z.string(), content: z.string()}),
      async execute({path, content}, {context}) {
        await context.sandbox.writeFile(path, content);
        return {path};
      },
    }),
    runCommand: asyncTool({
      description: "Run a shell command in the sandbox.",
      input: z.object({command: z.string()}),
      // A command isn't safe to repeat, so a failure goes to the model instead of a retry
      retry: {maxAttempts: 1},
      execute: ({command}, {context}) => context.sandbox.exec(command),
    }),
  },
});

export const codingSession = restate.object({
  name: "CodingSession",
  handlers: {
    *chat(message: string) {
      const ref = yield* openSandbox();
      try {
        const result = yield* coder.run(message, {
          conversation: new Conversation(),
          context: {sandbox: provider.connect(ref)},
        });
        if (result.status !== "completed") return result.output ?? result.reason;
        return result.output;
      } finally {
        const suspended = yield* restate.run(() => provider.suspend(ref), {name: "Suspend sandbox"});
        restate.state().set("sandbox", suspended);
      }
    },
    *close() {
      const ref = yield* restate.state().get<SandboxRef>("sandbox");
      if (ref) yield* restate.run(() => provider.destroy(ref), {name: "Destroy sandbox"});
      // Deletes the conversation and the sandbox reference
      restate.state().clearAll();
    },
  },
});

/** Resumes the session's sandbox, or provisions one on the first request. */
function* openSandbox(): restate.Operation<SandboxRef> {
  const key = restate.handlerRequest().key!;
  const stored = yield* restate.state().get<SandboxRef>("sandbox");
  const ref = stored
    ? yield* restate.run(() => provider.resume(stored), {name: "Resume sandbox"})
    : yield* restate.run(() => provider.provision(key), {name: "Provision sandbox"});
  // Store the reference right away, so that the next request finds the sandbox even if this one fails
  restate.state().set("sandbox", ref);
  return ref;
}
// <end_session>
