#!/usr/bin/env bun
import { $ } from "bun";

async function testClaude() {
  console.log("🔍 Testing Claude execution...\n");

  // Test 1: Check Claude is available
  try {
    const version = await $`claude --version`.text();
    console.log("✅ Claude version:", version.trim());
  } catch (e) {
    console.error("❌ Claude not found:", e);
    return;
  }

  // Test 2: Simple command
  console.log("\n📝 Test 2: Simple prompt");
  try {
    const result = await $`claude --dangerously-skip-permissions "say hello"`.text();
    console.log("✅ Result:", result.trim());
  } catch (e: any) {
    console.error("❌ Failed:", e.message);
    if (e.exitCode) console.error("Exit code:", e.exitCode);
    if (e.stderr) console.error("Stderr:", e.stderr.toString());
  }

  // Test 3: With model environment variable
  console.log("\n📝 Test 3: With model env var");
  try {
    process.env.ANTHROPIC_MODEL = "claude-3-5-sonnet-20241022";
    const result = await $`claude --dangerously-skip-permissions "hello world in python"`.text();
    console.log("✅ Result:", result.substring(0, 100) + "...");
  } catch (e: any) {
    console.error("❌ Failed:", e.message);
    if (e.exitCode) console.error("Exit code:", e.exitCode);
    if (e.stderr) console.error("Stderr:", e.stderr.toString());
  }

  // Test 4: Using array args
  console.log("\n📝 Test 4: Using array args");
  try {
    const args = ["--dangerously-skip-permissions", "hello world in python"];
    const result = await $`claude ${args}`.text();
    console.log("✅ Result:", result.substring(0, 100) + "...");
  } catch (e: any) {
    console.error("❌ Failed:", e.message);
    if (e.exitCode) console.error("Exit code:", e.exitCode);
    if (e.stderr) console.error("Stderr:", e.stderr.toString());
  }

  // Test 5: Check tmux
  console.log("\n📝 Test 5: Tmux availability");
  try {
    await $`tmux -V`.quiet();
    console.log("✅ Tmux is available");
  } catch {
    console.log("⚠️  Tmux not available");
  }
}

testClaude().catch(console.error);