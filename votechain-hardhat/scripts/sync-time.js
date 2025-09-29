const { network, ethers } = require("hardhat");

async function main() {
  const now = Math.floor(Date.now() / 1000);
  await network.provider.send("evm_setNextBlockTimestamp", [now]);
  await network.provider.send("evm_mine");
  console.log("区块时间已同步到:", new Date(now * 1000).toLocaleString());

  // 可选：读取 VoteChain 部署并打印某个提案状态（通过环境变量传入 PROPOSAL_ID）
  const id = process.env.PROPOSAL_ID ? Number(process.env.PROPOSAL_ID) : undefined;
  if (id) {
    try {
      const factory = await ethers.getContractFactory("VoteChain");
      // 通过 hardhat-deploy 的 artifact 解析已部署地址
      const deployment = require("../deployments/localhost/VoteChain.json");
      const contract = factory.attach(deployment.address);
      const status = await contract.getProposalStatus(id);
      console.log(`提案${id}状态:`, Number(status));
    } catch (e) {
      console.log("读取提案状态失败（可能未部署或ID不存在）:", e?.message || e);
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});





