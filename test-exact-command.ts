#!/usr/bin/env bun
import { $ } from "bun";

async function testExact() {
  console.log("Testing exact command that parallel would run...\n");
  
  // Set environment variable
  process.env.ANTHROPIC_MODEL = "claude-3-5-sonnet-20241022";
  
  // Build args exactly as parallel does
  const args = ["--print", "--dangerously-skip-permissions", "hello world in python"];
  
  console.log("Args array:", args);
  
  // Test 1: The way parallel does it
  try {
    console.log("\n📝 Test 1: Using array spread (as parallel does)");
    const result = await $`claude ${args}`.text();
    console.log("✅ Success:", result);
  } catch (e: any) {
    console.error("❌ Failed");
    console.error("Exit code:", e.exitCode);
    console.error("Message:", e.message);
    console.error("Stderr:", e.stderr?.toString());
    console.error("Stdout:", e.stdout?.toString());
  }
  
  // Test 2: Join manually
  try {
    console.log("\n📝 Test 2: Manually joined string");
    const cmd = `claude ${args.join(" ")}`;
    console.log("Command:", cmd);
    const result = await $`${cmd}`.text();
    console.log("✅ Success:", result);
  } catch (e: any) {
    console.error("❌ Failed:", e.message);
  }
  
  // Test 3: Individual args
  try {
    console.log("\n📝 Test 3: Individual args");
    const result = await $`claude --print --dangerously-skip-permissions "hello world in python"`.text();
    console.log("✅ Success:", result);
  } catch (e: any) {
    console.error("❌ Failed:", e.message);
  }
}

testExact().catch(console.error);