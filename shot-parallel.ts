#!/usr/bin/env bun
import { $ } from "bun";
import { parseArgs } from "util";
import { join, dirname } from "path";
import { homedir } from "os";

// Enhanced agent configurations with latest 2025 updates
const AGENT_CONFIGS = {
  claude: {
    name: "Claude Code",
    command: "claude",
    versionFlag: "--version",
    models: [
      "claude-3-5-sonnet-20241022",
      "claude-3-5-haiku-20241022",
      "claude-3-opus-20240229",
    ],
    defaultModel: "claude-3-5-sonnet-20241022",
    supportsInlineEdit: true,
    supportsMCP: true,
    mcpCommands: {
      list: "mcp list",
      add: "mcp add",
      remove: "mcp remove",
      info: "mcp info",
    },
  },
  cursor: {
    name: "Cursor CLI",
    command: "cursor",
    versionFlag: "--version",
    models: [
      "claude-3-5-sonnet-20241022",
      "claude-3-5-haiku-20241022",
      "gpt-4o",
      "gpt-4-turbo",
      "o1-preview",
      "o1-mini",
    ],
    defaultModel: "claude-3-5-sonnet-20241022",
    supportsInlineEdit: true,
    supportsMCP: false,
    envVar: "CURSOR_MODEL",
  },
  codex: {
    name: "Codex",
    command: "codex",
    versionFlag: "--version",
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
    versionFlag: "--version",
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
    versionFlag: "--version",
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

// Enhanced MCP server configurations with new servers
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
  gitmcp: {
    name: "gitmcp",
    command: "npx",
    args: ["-y", "gitmcp"],
    env: {},
  },
  context7: {
    name: "context7",
    command: "npx",
    args: ["-y", "@context7/mcp-server"],
    env: {
      CONTEXT7_API_KEY: process.env.CONTEXT7_API_KEY || "",
    },
  },
  rtfmbro: {
    name: "rtfmbro-mcp",
    command: "npx",
    args: ["-y", "rtfmbro-mcp"],
    env: {},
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

// Types
type Agent = keyof typeof AGENT_CONFIGS;
type MCPServer = keyof typeof MCP_SERVERS;

interface AgentSession {
  id: string;
  agent: Agent;
  model: string;
  mcpServers: MCPServer[];
  branch: string;
  tmuxSession: string;
  port?: number;
  startTime: number;
  endTime?: number;
  duration?: number;
  status: "running" | "completed" | "failed";
  output?: string;
  error?: string;
}

interface ParallelOptions {
  agents: Agent[];
  models?: Partial<Record<Agent, string>>;
  mcpCombinations?: MCPServer[][];
  prompt: string;
  verbose?: boolean;
  dryRun?: boolean;
  maxParallel?: number;
  useJujutsu?: boolean;
  setupDevServers?: boolean;
  monitorChanges?: boolean;
}

// Port manager for development servers
class PortManager {
  private static usedPorts = new Set<number>();
  private static basePort = 3000;

  static async getAvailablePort(): Promise<number> {
    let port = this.basePort;
    while (this.usedPorts.has(port)) {
      port++;
    }
    
    // Check if port is actually available
    try {
      const server = Bun.serve({
        port,
        fetch() {
          return new Response("test");
        },
      });
      server.stop();
      this.usedPorts.add(port);
      return port;
    } catch {
      return this.getAvailablePort();
    }
  }

  static releasePort(port: number) {
    this.usedPorts.delete(port);
  }
}

// Branch name generator
function generateBranchName(agent: Agent, mcpServers: MCPServer[], model: string, prompt: string): string {
  const promptWords = prompt.split(" ").slice(0, 3).join("-").toLowerCase().replace(/[^a-z0-9-]/g, "");
  const mcpPart = mcpServers.length > 0 ? mcpServers.join("-") : "no-mcp";
  const modelShort = model.split("-").slice(-1)[0];
  return `${agent}-${modelShort}-${mcpPart}-${promptWords}`;
}

// Jujutsu operations
class JujutsuManager {
  private static initialized = false;

  static async initialize() {
    if (this.initialized) return;
    
    // Check if jj is installed
    try {
      await $`jj --version`.quiet();
    } catch {
      console.error("❌ Jujutsu (jj) is not installed. Please install it first.");
      console.log("   brew install jj  # on macOS");
      console.log("   cargo install jj  # with Rust");
      process.exit(1);
    }

    // Check if repo is jj-initialized
    try {
      await $`jj status`.quiet();
      this.initialized = true;
    } catch {
      console.log("🔧 Initializing Jujutsu repository (Git-collocated)...");
      await $`jj git init --colocate`.quiet();
      this.initialized = true;
    }
  }

  static async createWorkspace(name: string): Promise<string> {
    await this.initialize();
    
    const workspacePath = `.jj-workspaces/${name}`;
    
    // Create new workspace
    await $`jj workspace add ${workspacePath}`.quiet();
    
    // Create a new change in the workspace
    await $`jj new -r @ --message "Agent session: ${name}"`.quiet();
    
    return workspacePath;
  }

  static async switchToWorkspace(name: string) {
    await $`jj workspace update ${name}`.quiet();
  }

  static async commitChanges(message: string) {
    await $`jj describe -m "${message}"`.quiet();
    await $`jj new`.quiet();
  }

  static async getCurrentRevision(): Promise<string> {
    const result = await $`jj log -r @ --no-graph --oneline`.text();
    return result.split(" ")[0];
  }
}

// Tmux session manager
class TmuxManager {
  static async createSession(name: string, command: string): Promise<void> {
    // Check if tmux is installed
    try {
      await $`tmux -V`.quiet();
    } catch {
      console.warn("⚠️  Tmux not installed, running without session isolation");
      return;
    }

    // Create new tmux session - don't quote the command so shell can parse it
    await $`tmux new-session -d -s ${name} ${command}`.quiet();
  }

  static async createSessionWithArgs(name: string, command: string, args: string[]): Promise<void> {
    // Check if tmux is installed
    try {
      await $`tmux -V`.quiet();
    } catch {
      console.warn("⚠️  Tmux not installed, running without session isolation");
      return;
    }

    // Create new tmux session with proper argument handling
    await $`tmux new-session -d -s ${name} ${command} ${args}`.quiet();
  }

  static async killSession(name: string) {
    try {
      await $`tmux kill-session -t ${name}`.quiet();
    } catch {
      // Session might not exist
    }
  }

  static async getSessionOutput(name: string): Promise<string> {
    try {
      const output = await $`tmux capture-pane -t ${name} -p`.text();
      return output;
    } catch {
      return "";
    }
  }

  static async listSessions(): Promise<string[]> {
    try {
      const output = await $`tmux list-sessions -F "#{session_name}"`.text();
      return output.split("\n").filter(Boolean);
    } catch {
      return [];
    }
  }
}

// MCP configuration manager
class MCPConfigManager {
  static async setupMCPForAgent(agent: Agent, servers: MCPServer[]): Promise<boolean> {
    const config = AGENT_CONFIGS[agent];
    
    if (!config.supportsMCP) {
      return false;
    }

    const configPath = await this.getConfigPath(agent);
    const configDir = dirname(configPath);

    // Ensure directory exists using Bun
    await Bun.write(join(configDir, ".keep"), "");

    // Read or create config
    let mcpConfig: any = {};
    const configFile = Bun.file(configPath);
    
    if (await configFile.exists()) {
      try {
        mcpConfig = await configFile.json();
      } catch {
        mcpConfig = {};
      }
    }

    // Ensure mcpServers section exists
    if (!mcpConfig.mcpServers) {
      mcpConfig.mcpServers = {};
    }

    // Add servers
    for (const serverName of servers) {
      const server = MCP_SERVERS[serverName];
      if (!server) continue;

      mcpConfig.mcpServers[server.name] = {
        command: server.command,
        args: server.args,
        env: server.env,
      };
    }

    // Write config using Bun
    await Bun.write(configPath, JSON.stringify(mcpConfig, null, 2));
    
    return true;
  }

  static async getConfigPath(agent: Agent): Promise<string> {
    switch (agent) {
      case "claude":
        return join(homedir(), "Library", "Application Support", "Claude", "claude_desktop_config.json");
      case "codex":
        return join(homedir(), ".codex", "mcp_config.json");
      default:
        return join(homedir(), `.${agent}`, "mcp_config.json");
    }
  }
}

// Agent runner with timing
class AgentRunner {
  private sessions: AgentSession[] = [];
  private monitoring = false;

  private async checkTmuxAvailable(): Promise<boolean> {
    try {
      await $`tmux -V`.quiet();
      return true;
    } catch {
      return false;
    }
  }

  async runParallel(options: ParallelOptions): Promise<AgentSession[]> {
    const { agents, models, mcpCombinations, prompt, verbose, useJujutsu, setupDevServers } = options;
    
    // Generate all combinations
    const tasks: Promise<AgentSession>[] = [];
    
    for (const agent of agents) {
      const model = models?.[agent] || AGENT_CONFIGS[agent].defaultModel;
      const combinations = mcpCombinations || [[]];
      
      for (const mcpServers of combinations) {
        const sessionId = `${agent}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
        const branch = generateBranchName(agent, mcpServers, model, prompt);
        const tmuxSession = `shot-${sessionId}`;
        
        const session: AgentSession = {
          id: sessionId,
          agent,
          model,
          mcpServers,
          branch,
          tmuxSession,
          startTime: Date.now(),
          status: "running",
        };
        
        this.sessions.push(session);
        tasks.push(this.runAgent(session, prompt, verbose, useJujutsu, setupDevServers));
      }
    }

    // Start monitoring if requested
    if (options.monitorChanges) {
      this.startMonitoring();
    }

    // Run with concurrency limit
    const maxParallel = options.maxParallel || 5;
    const results: AgentSession[] = [];
    
    for (let i = 0; i < tasks.length; i += maxParallel) {
      const batch = tasks.slice(i, i + maxParallel);
      const batchResults = await Promise.all(batch);
      results.push(...batchResults);
    }

    return results;
  }

  private async runAgent(
    session: AgentSession,
    prompt: string,
    verbose?: boolean,
    useJujutsu?: boolean,
    setupDevServers?: boolean
  ): Promise<AgentSession> {
    try {
      // Setup Jujutsu workspace if enabled
      if (useJujutsu) {
        await JujutsuManager.createWorkspace(session.branch);
      }

      // Setup MCP if needed
      if (session.mcpServers.length > 0) {
        await MCPConfigManager.setupMCPForAgent(session.agent, session.mcpServers);
      }

      // Get port for dev server if needed
      if (setupDevServers) {
        session.port = await PortManager.getAvailablePort();
      }

      // Build command
      const config = AGENT_CONFIGS[session.agent];
      const args: string[] = [];
      
      // Add model configuration
      if (session.agent === "claude") {
        process.env.ANTHROPIC_MODEL = session.model;
      } else if (session.agent === "cursor") {
        process.env.CURSOR_MODEL = session.model;
        args.push("--model", session.model);
      } else {
        args.push("--model", session.model);
      }

      // Add automation flags based on agent
      if (session.agent === "claude") {
        // Claude needs --print for non-interactive mode
        args.push("--print");
        args.push("--dangerously-skip-permissions");
      } else if (session.agent === "cursor") {
        // Cursor might use different automation flags
        args.push("--no-confirm");
      }
      
      // Add prompt
      args.push(prompt);

      if (verbose) {
        // Get version
        let version = "";
        try {
          const versionCmd = config.versionFlag || "--version";
          const versionResult = await $`${config.command} ${versionCmd}`.quiet().text();
          version = versionResult.trim().split('\n')[0];
        } catch {
          version = "unknown version";
        }
        
        console.log(`\n🚀 Starting ${config.name} (${version})`);
        console.log(`📝 Model: ${session.model}`);
        console.log(`🌳 Branch: ${session.branch}`);
        console.log(`🔌 MCP: ${session.mcpServers.join(", ") || "none"}`);
        if (session.port) {
          console.log(`🌐 Dev server port: ${session.port}`);
        }
      }

      // Run directly without tmux for better error capture
      // Check if we should use tmux
      const useTmux = await this.checkTmuxAvailable();
      
      if (useTmux) {
        // Run in tmux session - pass command and args separately for proper escaping
        await TmuxManager.createSessionWithArgs(session.tmuxSession, config.command, args);
        
        // Wait for completion with better monitoring
        const startTime = Date.now();
        const timeout = 300000; // 5 minutes timeout
        let lastOutputLength = 0;
        let noChangeCount = 0;
        
        while (Date.now() - startTime < timeout) {
          await Bun.sleep(2000); // Check every 2 seconds
          
          try {
            const output = await TmuxManager.getSessionOutput(session.tmuxSession);
            session.output = output;
            
            // Check if output has stopped changing (likely done)
            if (output.length === lastOutputLength) {
              noChangeCount++;
              if (noChangeCount > 5) { // No change for 10 seconds
                break;
              }
            } else {
              noChangeCount = 0;
              lastOutputLength = output.length;
            }
            
            // Check for common completion indicators
            const lowerOutput = output.toLowerCase();
            if (lowerOutput.includes("done!") || 
                lowerOutput.includes("completed") ||
                lowerOutput.includes("finished") ||
                lowerOutput.includes("✓") ||
                lowerOutput.includes("✅")) {
              break;
            }
          } catch (e) {
            // Session might have ended
            break;
          }
        }
        
        // Get final output
        try {
          session.output = await TmuxManager.getSessionOutput(session.tmuxSession);
        } catch {
          // Session ended, that's ok
        }
      } else {
        // Run directly for better debugging
        try {
          if (verbose) {
            console.log(`📟 Executing: ${config.command} with args:`, args);
          }
          
          // Use proper shell command with array spreading
          const result = await $`${config.command} ${args}`.text();
          session.output = result;
          
          if (verbose && session.output) {
            console.log(`📄 Output: ${session.output.substring(0, 200)}...`);
          }
        } catch (cmdError: any) {
          session.error = `Command failed: ${cmdError.message || cmdError}`;
          if (cmdError.exitCode !== undefined) {
            session.error += `\nExit code: ${cmdError.exitCode}`;
          }
          if (cmdError.stderr) {
            session.error += `\nStderr: ${cmdError.stderr.toString()}`;
          }
          if (cmdError.stdout) {
            session.error += `\nStdout: ${cmdError.stdout.toString()}`;
          }
          if (verbose) {
            console.error(`❌ Command execution error:`);
            console.error(`   Command: ${config.command}`);
            console.error(`   Args:`, args);
            console.error(`   Error:`, cmdError);
          }
          throw new Error(session.error);
        }
      }

      // Calculate duration
      session.endTime = Date.now();
      session.duration = (session.endTime - session.startTime) / 1000; // in seconds
      session.status = "completed";
      session.output = await TmuxManager.getSessionOutput(session.tmuxSession);

      if (verbose) {
        console.log(`✅ ${session.agent} completed in ${session.duration}s`);
      }

      // Cleanup
      await TmuxManager.killSession(session.tmuxSession);
      
      if (session.port) {
        PortManager.releasePort(session.port);
      }

    } catch (error) {
      session.status = "failed";
      session.error = error instanceof Error ? error.message : String(error);
      session.endTime = Date.now();
      session.duration = (session.endTime - session.startTime) / 1000;
      
      console.error(`❌ ${session.agent} failed: ${session.error}`);
    }

    return session;
  }

  private startMonitoring() {
    if (this.monitoring) return;
    this.monitoring = true;

    const interval = setInterval(async () => {
      console.clear();
      console.log("📊 Agent Status Monitor");
      console.log("═".repeat(80));
      
      for (const session of this.sessions) {
        const duration = session.duration || ((Date.now() - session.startTime) / 1000);
        const status = session.status === "running" ? "🔄" : session.status === "completed" ? "✅" : "❌";
        
        console.log(`${status} ${session.agent} (${session.model})`);
        console.log(`   Branch: ${session.branch}`);
        console.log(`   MCP: ${session.mcpServers.join(", ") || "none"}`);
        console.log(`   Duration: ${duration.toFixed(1)}s`);
        
        if (session.port) {
          console.log(`   Port: ${session.port}`);
        }
        
        console.log();
      }

      // Stop monitoring when all complete
      if (this.sessions.every(s => s.status !== "running")) {
        clearInterval(interval);
        this.monitoring = false;
      }
    }, 2000);
  }

  async generateReport(): Promise<string> {
    const report: string[] = [
      "# 📊 Shot Parallel Execution Report",
      "",
      `Generated: ${new Date().toISOString()}`,
      "",
      "## Summary",
      `- Total agents: ${this.sessions.length}`,
      `- Completed: ${this.sessions.filter(s => s.status === "completed").length}`,
      `- Failed: ${this.sessions.filter(s => s.status === "failed").length}`,
      "",
      "## Sessions",
      "",
    ];

    for (const session of this.sessions) {
      report.push(`### ${session.agent} - ${session.model}`);
      report.push(`- **Status**: ${session.status}`);
      report.push(`- **Branch**: ${session.branch}`);
      report.push(`- **MCP Servers**: ${session.mcpServers.join(", ") || "none"}`);
      report.push(`- **Duration**: ${session.duration?.toFixed(2)}s`);
      
      if (session.port) {
        report.push(`- **Dev Port**: ${session.port}`);
      }
      
      if (session.error) {
        report.push(`- **Error**: ${session.error}`);
      }
      
      report.push("");
    }

    const reportContent = report.join("\n");
    const reportPath = `shot-report-${Date.now()}.md`;
    await Bun.write(reportPath, reportContent);
    
    return reportPath;
  }
}

// Parse command line arguments
function parseArguments() {
  const { values, positionals } = parseArgs({
    args: Bun.argv,
    options: {
      agents: {
        type: "string",
        short: "a",
        multiple: true,
      },
      models: {
        type: "string",
        short: "m",
        multiple: true,
      },
      mcp: {
        type: "string",
        short: "c",
        multiple: true,
      },
      parallel: {
        type: "string",
        short: "p",
        default: "5",
      },
      jujutsu: {
        type: "boolean",
        short: "j",
        default: false, // Temporarily disable for debugging
      },
      "dev-servers": {
        type: "boolean",
        short: "d",
        default: false,
      },
      monitor: {
        type: "boolean",
        short: "M",
        default: true,
      },
      verbose: {
        type: "boolean",
        short: "v",
        default: false,
      },
      "dry-run": {
        type: "boolean",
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

  const prompt = positionals.slice(2).join(" ");
  if (!prompt) {
    console.error("❌ No prompt provided");
    printHelp();
    process.exit(1);
  }

  // Parse agents
  const agents = (values.agents || ["claude"]) as Agent[];
  
  // Parse models
  const models: Partial<Record<Agent, string>> = {};
  if (values.models) {
    const modelList = values.models as string[];
    agents.forEach((agent, i) => {
      models[agent] = modelList[i] || AGENT_CONFIGS[agent].defaultModel;
    });
  }

  // Parse MCP combinations
  const mcpServers = (values.mcp || []) as MCPServer[];
  const mcpCombinations: MCPServer[][] = [];
  
  if (mcpServers.length > 0) {
    // Generate combinations (simplified - could be more complex)
    mcpCombinations.push([]); // No MCP
    mcpCombinations.push(mcpServers); // All MCP
    
    // Individual MCP servers
    for (const server of mcpServers) {
      mcpCombinations.push([server]);
    }
  } else {
    mcpCombinations.push([]); // Just no MCP
  }

  return {
    agents,
    models,
    mcpCombinations,
    prompt,
    maxParallel: parseInt(values.parallel as string),
    useJujutsu: values.jujutsu as boolean,
    setupDevServers: values["dev-servers"] as boolean,
    monitorChanges: values.monitor as boolean,
    verbose: values.verbose as boolean,
    dryRun: values["dry-run"] as boolean,
  };
}

function printHelp() {
  console.log(`
🤖 Shot Parallel - Run multiple AI agents in parallel

Usage: shot-parallel [options] <prompt>

Options:
  -a, --agents <name>      Agents to run (can specify multiple)
                           Available: ${Object.keys(AGENT_CONFIGS).join(", ")}
  -m, --models <name>      Models for each agent (in order)
  -c, --mcp <server>       MCP servers to test combinations
                           Available: ${Object.keys(MCP_SERVERS).join(", ")}
  -p, --parallel <n>       Max parallel executions (default: 5)
  -j, --jujutsu           Use Jujutsu for branch management (default: true)
  -d, --dev-servers       Setup development servers with ports
  -M, --monitor           Monitor agent status in real-time (default: true)
  -v, --verbose           Verbose output
  --dry-run               Show what would be run without executing
  -h, --help              Show this help message

Features:
  🤖 Run multiple AI coding agents in parallel
  🌳 Use Jujutsu with Git collocated for branch management
  🖥️  Tmux session management for each agent
  🚀 Automatic development server setup with port management
  📊 Real-time monitoring of agent status and code changes
  ⏱️  Timing measurement for each agent execution
  📝 Detailed execution reports

Examples:
  # Run multiple agents with same prompt
  shot-parallel -a claude -a codex "implement user authentication"

  # Test different MCP combinations
  shot-parallel -a claude -c gitmcp -c context7 -c rtfmbro "analyze codebase"

  # Run with specific models
  shot-parallel -a claude -a codex -m claude-3-5-sonnet -m gpt-4o "refactor API"

  # Full parallel execution with monitoring
  shot-parallel -a claude -a codex -a ampcode -c gitmcp -c context7 \\
    -j -d -M "build a REST API with authentication"

MCP Combinations:
  When MCP servers are specified, the tool will test:
  - No MCP servers
  - All specified MCP servers together
  - Each MCP server individually
  
  This helps identify which MCP configuration works best for your task.

Branch Naming:
  Branches are automatically named using:
  <agent>-<model>-<mcp>-<prompt-words>
  
  Example: claude-sonnet-gitmcp-context7-build-rest-api

Reports:
  After execution, a detailed report is generated with:
  - Execution times for each agent
  - Success/failure status
  - Branch names for review
  - Port assignments for dev servers
`);
}

// Main execution
async function main() {
  const options = parseArguments();

  if (options.dryRun) {
    console.log("🔍 Dry run mode - showing what would be executed:");
    console.log(`Agents: ${options.agents.join(", ")}`);
    console.log(`Prompt: ${options.prompt}`);
    console.log(`MCP Combinations: ${options.mcpCombinations.length} combinations`);
    options.mcpCombinations.forEach((combo, i) => {
      console.log(`  ${i + 1}. ${combo.length > 0 ? combo.join(", ") : "(no MCP)"}`);
    });
    return;
  }

  const runner = new AgentRunner();
  
  console.log("🚀 Starting parallel agent execution...");
  console.log(`📝 Prompt: ${options.prompt}`);
  console.log(`🤖 Agents: ${options.agents.join(", ")}`);
  
  const sessions = await runner.runParallel(options);
  
  // Generate report
  const reportPath = await runner.generateReport();
  console.log(`\n📊 Report saved to: ${reportPath}`);
  
  // Summary
  console.log("\n✨ Execution Summary:");
  for (const session of sessions) {
    const icon = session.status === "completed" ? "✅" : "❌";
    console.log(`${icon} ${session.agent} (${session.model}) - ${session.duration?.toFixed(1)}s`);
  }
}

// Run the script
main().catch((error) => {
  console.error("❌ Fatal error:", error);
  process.exit(1);
});