import { execSync } from "child_process";

try {
  execSync("pgrep -f 'hardhat node'", { stdio: "ignore" });
  console.log("Hardhat node is running.");
} catch {
  console.log("Hardhat node not detected.");
}





