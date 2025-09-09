#!/usr/bin/env bun
import { $ } from "bun";

console.log("Direct test of Claude command...");

const command = "claude";
const args = ["--print", "--dangerously-skip-permissions", "hello world in python"];

console.log("Command:", command);
console.log("Args:", args);

process.env.ANTHROPIC_MODEL = "claude-3-5-sonnet-20241022";

try {
  const result = await $`${command} ${args}`.text();
  console.log("✅ Success!");
  console.log("Output:", result);
} catch (e: any) {
  console.error("❌ Error occurred!");
  console.error("Exit code:", e.exitCode);
  console.error("Error message:", e.message);
  console.error("Full error:", e);
  
  // Try to get more info
  if (e.stdout) {
    console.error("Stdout:", e.stdout.toString());
  }
  if (e.stderr) {
    console.error("Stderr:", e.stderr.toString());
  }
}