# Restate Plugin for Coding Agents

Go to [https://github.com/restatedev/skills](https://github.com/restatedev/skills) to install the skill.

This folder is where the skill is stored, code snippets are tested in CI, and the skill is kept up to date with new releases.

> **For `building-restate-services`, make edits in the `src` folder only.** `scripts/loadScripts.js` generates `skills/building-restate-services` from `src` by replacing `CODE_LOAD` tags. Skills without `CODE_LOAD` tags (such as `skills/diagnosing-restate-cloud`) live directly under `skills/`.

## What's included

- **Restate skill (`building-restate-services`)**: Teaches Restate concepts, guides through design and implementation, covers pitfalls and best practices across TypeScript, Python, Java, and Go
- **Cloud diagnosis skill (`diagnosing-restate-cloud`)**: Read-only incident triage workflow for Restate Cloud (and self-hosted Restate Server 1.8+), paired with `@restatedev/scout`
- **Restate docs MCP server**: Auto-configured access to the full Restate documentation for testing patterns, deployment, server configuration, and advanced topics

## What the skill covers

- **Concepts**: Durable execution, service types (Service, Virtual Object, Workflow), programming model
- **Design**: Service type selection, Virtual Object keying strategy, deadlock prevention, architecture patterns
- **Migration/translation**: Mapping from workflow orchestrators and existing applications to Restate
- **Implementation**: Per-SDK API references with pitfall warnings (TypeScript, Python, Java, Go)
- **AI agents**: Integration patterns for Vercel AI SDK, OpenAI Agents SDK, Google ADK, Pydantic AI
- **Debugging**: Common errors, journal mismatches, CLI commands, admin API

## What the MCP server covers

The bundled MCP server at `https://docs.restate.dev/mcp` provides access to the full Restate documentation, including:

- Testing patterns per SDK
- Deployment guides (Kubernetes, Lambda, Vercel, Cloudflare Workers)
- Server configuration
- Kafka integration
- Cluster management
- Security and authentication
- SQL introspection reference