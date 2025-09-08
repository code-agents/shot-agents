#!/usr/bin/env bun
import { $ } from "bun";
import { parseArgs } from "util";
import { homedir } from "os";
import { join, dirname } from "path";

// Agent configurations with their respective model options
const AGENT_CONFIGS = {
  claude: {
    name: "Claude Code",
    command: "claude",
    models: [
      "claude-3-5-sonnet-20241022",
      "claude-3-5-haiku-20241022",
      "claude-3-opus-20240229",
    ],
    defaultModel: "claude-3-5-sonnet-20241022",
    supportsInlineEdit: true,
    supportsMCP: true,
  },
  codex: {
    name: "Codex",
    command: "codex",
    models: [
      "claude-3-5-sonnet-20241022",
      "gpt-4o",
      "gpt-4-turbo",
      "o1-preview",
      "o1-mini",
    ],
    defaultModel: "claude-3-5-sonnet-20241022",
    supportsInlineEdit: false,
    supportsMCP: true,
  },
  ampcode: {
    name: "AmpCode",
    command: "ampcode",
    models: [
      "claude-3-5-sonnet-20241022",
      "claude-3-5-haiku-20241022",
      "gpt-4o",
      "gpt-4-turbo",
    ],
    defaultModel: "claude-3-5-sonnet-20241022",
    supportsInlineEdit: false,
    supportsMCP: false,
  },
  warp: {
    name: "Warp AI",
    command: "warp",
    models: [
      "claude-3-5-sonnet-20241022",
      "gpt-4o",
      "gpt-4-turbo",
    ],
    defaultModel: "gpt-4o",
    supportsInlineEdit: false,
    supportsMCP: false,
  },
};

// MCP server configurations
const MCP_SERVERS = {
  filesystem: {
    name: "filesystem",
    command: "npx",
    args: ["-y", "@modelcontextprotocol/server-filesystem"],
    env: {},
  },
  github: {
    name: "github",
    command: "npx",
    args: ["-y", "@modelcontextprotocol/server-github"],
    env: {
      GITHUB_PERSONAL_ACCESS_TOKEN: process.env.GITHUB_TOKEN || "",
    },
  },
  postgres: {
    name: "postgres",
    command: "npx",
    args: ["-y", "@modelcontextprotocol/server-postgres"],
    env: {
      POSTGRES_CONNECTION_STRING: process.env.POSTGRES_URL || "",
    },
  },
  brave: {
    name: "brave-search",
    command: "npx",
    args: ["-y", "@modelcontextprotocol/server-brave-search"],
    env: {
      BRAVE_API_KEY: process.env.BRAVE_API_KEY || "",
    },
  },
};

type Agent = keyof typeof AGENT_CONFIGS;
type MCPServer = keyof typeof MCP_SERVERS;

interface Options {
  agent: Agent;
  model?: string;
  mcp?: MCPServer[];
  setupMcp?: boolean;
  listModels?: boolean;
  verbose?: boolean;
  inline?: boolean;
}

// Parse command line arguments
function parseArguments(): { prompt?: string; options: Options } {
  const { values, positionals } = parseArgs({
    args: Bun.argv,
    options: {
      agent: {
        type: "string",
        short: "a",
        default: "claude",
      },
      model: {
        type: "string",
        short: "m",
      },
      mcp: {
        type: "string",
        short: "c",
        multiple: true,
      },
      "setup-mcp": {
        type: "boolean",
        default: false,
      },
      "list-models": {
        type: "boolean",
        short: "l",
        default: false,
      },
      verbose: {
        type: "boolean",
        short: "v",
        default: false,
      },
      inline: {
        type: "boolean",
        short: "i",
        default: false,
      },
      help: {
        type: "boolean",
        short: "h",
        default: false,
      },
    },
    strict: true,
    allowPositionals: true,
  });

  if (values.help) {
    printHelp();
    process.exit(0);
  }

  const agent = values.agent as Agent;
  if (!AGENT_CONFIGS[agent]) {
    console.error(`❌ Unknown agent: ${agent}`);
    console.log(`Available agents: ${Object.keys(AGENT_CONFIGS).join(", ")}`);
    process.exit(1);
  }

  const prompt = positionals.slice(2).join(" ");

  return {
    prompt: prompt || undefined,
    options: {
      agent,
      model: values.model,
      mcp: values.mcp as MCPServer[] | undefined,
      setupMcp: values["setup-mcp"],
      listModels: values["list-models"],
      verbose: values.verbose,
      inline: values.inline,
    },
  };
}

function printHelp() {
  console.log(`
🚀 Shot - One-shot AI Agent Runner

Usage: shot [options] <prompt>

Options:
  -a, --agent <name>     Agent to use (default: claude)
                         Available: ${Object.keys(AGENT_CONFIGS).join(", ")}
  -m, --model <name>     Model to use (agent-specific)
  -c, --mcp <server>     Enable MCP server(s)
                         Available: ${Object.keys(MCP_SERVERS).join(", ")}
  -i, --inline           Use inline edit mode (if supported)
  -l, --list-models      List available models for the agent
  --setup-mcp            Setup MCP configuration for the agent
  -v, --verbose          Verbose output
  -h, --help             Show this help message

Examples:
  # Simple prompt with default agent (Claude)
  shot "explain this code"

  # Use specific agent and model
  shot -a codex -m gpt-4o "refactor this function"

  # Enable MCP servers
  shot -a claude -c filesystem -c github "analyze the repository"

  # Setup MCP for an agent
  shot -a claude --setup-mcp

  # List available models
  shot -a codex --list-models
`);
}

async function listModels(agent: Agent) {
  const config = AGENT_CONFIGS[agent];
  console.log(`\n📋 Available models for ${config.name}:\n`);
  config.models.forEach((model, index) => {
    const isDefault = model === config.defaultModel;
    console.log(`  ${index + 1}. ${model}${isDefault ? " (default)" : ""}`);
  });
  console.log();
}

async function setupMCPConfig(agent: Agent, servers: MCPServer[]) {
  const config = AGENT_CONFIGS[agent];
  
  if (!config.supportsMCP) {
    console.error(`❌ ${config.name} does not support MCP`);
    return false;
  }

  console.log(`\n🔧 Setting up MCP for ${config.name}...`);

  // Determine config path based on agent
  let configPath: string;
  if (agent === "claude") {
    configPath = join(homedir(), "Library", "Application Support", "Claude", "claude_desktop_config.json");
  } else if (agent === "codex") {
    configPath = join(homedir(), ".codex", "mcp_config.json");
  } else {
    console.error(`❌ MCP setup not implemented for ${config.name}`);
    return false;
  }

  // Create directory if it doesn't exist using Bun file API
  const configDir = dirname(configPath);
  const dirFile = Bun.file(join(configDir, ".keep"));
  if (!(await dirFile.exists())) {
    // Create directory by writing a keep file
    await Bun.write(join(configDir, ".keep"), "");
  }

  // Read existing config or create new one using Bun file API
  let mcpConfig: any = {};
  const configFile = Bun.file(configPath);
  
  if (await configFile.exists()) {
    try {
      mcpConfig = await configFile.json();
    } catch (e) {
      console.warn("⚠️  Could not read existing config, creating new one");
    }
  }

  // Ensure mcpServers section exists
  if (!mcpConfig.mcpServers) {
    mcpConfig.mcpServers = {};
  }

  // Add selected servers
  for (const serverName of servers) {
    const server = MCP_SERVERS[serverName];
    if (!server) {
      console.warn(`⚠️  Unknown MCP server: ${serverName}`);
      continue;
    }

    mcpConfig.mcpServers[server.name] = {
      command: server.command,
      args: server.args,
      env: server.env,
    };

    console.log(`✅ Added ${server.name} to MCP config`);
  }

  // Write config back using Bun file API
  await Bun.write(configPath, JSON.stringify(mcpConfig, null, 2));
  console.log(`\n✅ MCP configuration saved to: ${configPath}`);
  console.log("🔄 Please restart the agent for changes to take effect\n");

  return true;
}

async function runAgent(prompt: string, options: Options) {
  const config = AGENT_CONFIGS[options.agent];
  const model = options.model || config.defaultModel;

  // Validate model
  if (!config.models.includes(model)) {
    console.error(`❌ Model '${model}' is not available for ${config.name}`);
    console.log(`Available models: ${config.models.join(", ")}`);
    process.exit(1);
  }

  // Build command arguments
  const args: string[] = [];

  // Add model selection based on agent
  if (options.agent === "claude") {
    // Claude Code uses environment variable for model
    process.env.ANTHROPIC_MODEL = model;
  } else if (options.agent === "codex") {
    args.push("--model", model);
  } else if (options.agent === "ampcode") {
    args.push("-m", model);
  } else if (options.agent === "warp") {
    // Warp might use different syntax
    args.push("--ai-model", model);
  }

  // Add inline mode if supported and requested
  if (options.inline && config.supportsInlineEdit) {
    args.push("--inline");
  }

  // Add the prompt
  args.push(prompt);

  if (options.verbose) {
    console.log(`\n🤖 Running ${config.name}`);
    console.log(`📝 Model: ${model}`);
    console.log(`💬 Prompt: ${prompt}`);
    if (options.mcp && options.mcp.length > 0) {
      console.log(`🔌 MCP Servers: ${options.mcp.join(", ")}`);
    }
    console.log(`📟 Command: ${config.command} ${args.join(" ")}\n`);
  }

  // Run the command
  try {
    const result = await $`${config.command} ${args}`.text();
    console.log(result);
  } catch (error) {
    console.error(`❌ Error running ${config.name}:`, error);
    process.exit(1);
  }
}

// Main execution
async function main() {
  const { prompt, options } = parseArguments();

  // Handle list models
  if (options.listModels) {
    await listModels(options.agent);
    return;
  }

  // Handle MCP setup
  if (options.setupMcp) {
    const servers = options.mcp || Object.keys(MCP_SERVERS) as MCPServer[];
    await setupMCPConfig(options.agent, servers);
    return;
  }

  // Require prompt for running agent
  if (!prompt) {
    console.error("❌ No prompt provided");
    console.log("Usage: shot [options] <prompt>");
    console.log("Run 'shot --help' for more information");
    process.exit(1);
  }

  // Setup MCP if requested
  if (options.mcp && options.mcp.length > 0) {
    const config = AGENT_CONFIGS[options.agent];
    if (!config.supportsMCP) {
      console.warn(`⚠️  ${config.name} does not support MCP, ignoring MCP servers`);
    } else {
      console.log("🔌 MCP servers will be used if configured in the agent");
    }
  }

  // Run the agent
  await runAgent(prompt, options);
}

// Run the script
main().catch((error) => {
  console.error("❌ Fatal error:", error);
  process.exit(1);
});