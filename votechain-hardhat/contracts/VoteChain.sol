// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, euint32, externalEuint32} from "@fhevm/solidity/lib/FHE.sol";
import {SepoliaConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @title VoteChain — 全同态隐私投票（UI重制版）
/// @notice 方法、事件与结构均与 SecretBallotBox 有所区别，但功能对等
contract VoteChain is SepoliaConfig {
    struct ProposalMeta {
        string proposalTitle;
        string proposalDesc;
        string[] choices;
        uint64 launchTime;
        uint64 closeTime;
        bool resultsRevealed;
        address creator;
    }

    struct EncryptedSubmission {
        uint256 submissionId;
        uint256 proposalIndex;
        euint32 encryptedSelection;
        address participant;
    }

    struct AggregateResult {
        uint256 proposalIndex;
        uint32[] countsPerChoice;
        string proofDigest;
        uint64 timestamp;
    }

    event ProposalLaunched(uint256 indexed proposalIndex, address indexed creator, string title, uint64 launchTime, uint64 closeTime);
    event VoteSubmitted(uint256 indexed proposalIndex, address indexed participant);
    event AggregatePublished(uint256 indexed proposalIndex, uint32[] countsPerChoice, string proofDigest);

    uint256 private _proposalSeq;
    uint256 private _submissionSeq;

    mapping(uint256 => ProposalMeta) private _proposals;
    mapping(uint256 => uint256[]) private _proposalSubmissions;
    mapping(uint256 => EncryptedSubmission) private _submissions;
    mapping(uint256 => mapping(address => uint32)) private _addressSubmissionCount;
    mapping(uint256 => uint32) private _maxSubmissionsPerAddress;
    mapping(uint256 => uint256) private _totalSubmissionCount;

    mapping(uint256 => AggregateResult) private _aggregateResults;
    mapping(uint256 => euint32[]) private _encryptedAggregates;

    modifier onlyExistingProposal(uint256 proposalIndex) {
        require(bytes(_proposals[proposalIndex].proposalTitle).length != 0, "Proposal not found");
        _;
    }

    function getProposalInfo(uint256 proposalIndex)
        external
        view
        onlyExistingProposal(proposalIndex)
        returns (
            string memory proposalTitle,
            string memory proposalDesc,
            string[] memory choices,
            uint64 launchTime,
            uint64 closeTime,
            bool resultsRevealed,
            address creator
        )
    {
        ProposalMeta storage p = _proposals[proposalIndex];
        return (p.proposalTitle, p.proposalDesc, p.choices, p.launchTime, p.closeTime, p.resultsRevealed, p.creator);
    }

    function getTotalProposals() external view returns (uint256) {
        return _proposalSeq;
    }

    /// 0未开始/1进行中/2已结束/3已公布
    function getProposalStatus(uint256 proposalIndex) external view onlyExistingProposal(proposalIndex) returns (uint8) {
        ProposalMeta storage p = _proposals[proposalIndex];
        if (p.resultsRevealed) return 3;
        if (block.timestamp < p.launchTime) return 0;
        if (block.timestamp <= p.closeTime) return 1;
        return 2;
    }

    function getEncryptedSubmissions(uint256 proposalIndex)
        external
        view
        onlyExistingProposal(proposalIndex)
        returns (EncryptedSubmission[] memory submissions)
    {
        uint256[] storage ids = _proposalSubmissions[proposalIndex];
        submissions = new EncryptedSubmission[](ids.length);
        for (uint256 i = 0; i < ids.length; i++) {
            submissions[i] = _submissions[ids[i]];
        }
    }

    function launchProposal(
        string memory proposalTitle,
        string memory proposalDesc,
        string[] memory choices,
        uint64 launchTime,
        uint64 closeTime,
        uint32 maxVotesPerParticipant
    ) external returns (uint256 proposalIndex) {
        require(bytes(proposalTitle).length > 0, "Invalid title");
        require(choices.length >= 2, "Need >=2 choices");
        require(closeTime > launchTime && closeTime > block.timestamp, "Invalid time window");

        _proposalSeq += 1;
        proposalIndex = _proposalSeq;

        ProposalMeta storage p = _proposals[proposalIndex];
        p.proposalTitle = proposalTitle;
        p.proposalDesc = proposalDesc;
        p.choices = choices;
        p.launchTime = launchTime;
        p.closeTime = closeTime;
        p.resultsRevealed = false;
        p.creator = msg.sender;

        _maxSubmissionsPerAddress[proposalIndex] = maxVotesPerParticipant == 0 ? 1 : maxVotesPerParticipant;

        emit ProposalLaunched(proposalIndex, msg.sender, proposalTitle, launchTime, closeTime);
    }

    function submitVote(
        uint256 proposalIndex,
        externalEuint32 inputEncryptedSelection,
        bytes calldata inputProof
    ) external onlyExistingProposal(proposalIndex) {
        ProposalMeta storage p = _proposals[proposalIndex];
        require(block.timestamp >= p.launchTime && block.timestamp <= p.closeTime, "Not in voting window");

        euint32 encryptedSelection = FHE.fromExternal(inputEncryptedSelection, inputProof);

        FHE.allowThis(encryptedSelection);
        FHE.allow(encryptedSelection, msg.sender);

        uint32 used = _addressSubmissionCount[proposalIndex][msg.sender];
        require(used < _maxSubmissionsPerAddress[proposalIndex], "Vote quota exceeded");
        _addressSubmissionCount[proposalIndex][msg.sender] = used + 1;

        _submissionSeq += 1;
        uint256 submissionId = _submissionSeq;
        _submissions[submissionId] = EncryptedSubmission({
            submissionId: submissionId,
            proposalIndex: proposalIndex,
            encryptedSelection: encryptedSelection,
            participant: msg.sender
        });
        _proposalSubmissions[proposalIndex].push(submissionId);
        _totalSubmissionCount[proposalIndex] += 1;

        emit VoteSubmitted(proposalIndex, msg.sender);
    }

    function submitVoteOneHot(
        uint256 proposalIndex,
        externalEuint32[] calldata encryptedOneHot,
        bytes calldata inputProof
    ) external onlyExistingProposal(proposalIndex) {
        ProposalMeta storage p = _proposals[proposalIndex];
        require(block.timestamp >= p.launchTime && block.timestamp <= p.closeTime, "Not in voting window");
        require(encryptedOneHot.length == p.choices.length, "onehot length");

        uint32 used = _addressSubmissionCount[proposalIndex][msg.sender];
        require(used < _maxSubmissionsPerAddress[proposalIndex], "Vote quota exceeded");
        _addressSubmissionCount[proposalIndex][msg.sender] = used + 1;

        euint32[] memory enc = new euint32[](encryptedOneHot.length);
        for (uint256 i = 0; i < encryptedOneHot.length; i++) {
            enc[i] = FHE.fromExternal(encryptedOneHot[i], inputProof);
        }

        euint32[] storage agg = _encryptedAggregates[proposalIndex];
        if (agg.length == 0) {
            for (uint256 i = 0; i < enc.length; i++) {
                agg.push(enc[i]);
            }
        } else {
            require(agg.length == enc.length, "aggregate length mismatch");
            for (uint256 i = 0; i < enc.length; i++) {
                agg[i] = FHE.add(agg[i], enc[i]);
            }
        }

        for (uint256 i = 0; i < enc.length; i++) {
            FHE.allowThis(agg[i]);
            FHE.allow(agg[i], p.creator);
            FHE.allow(agg[i], msg.sender);
        }

        _totalSubmissionCount[proposalIndex] += 1;
        emit VoteSubmitted(proposalIndex, msg.sender);
    }

    function publishAggregateResult(
        uint256 proposalIndex,
        uint32[] calldata countsPerChoice,
        string calldata proofDigest
    ) external onlyExistingProposal(proposalIndex) {
        ProposalMeta storage p = _proposals[proposalIndex];
        require(block.timestamp > p.closeTime, "Voting not ended");
        require(!p.resultsRevealed, "Already published");
        require(countsPerChoice.length == p.choices.length, "Length mismatch");

        _aggregateResults[proposalIndex] = AggregateResult({
            proposalIndex: proposalIndex,
            countsPerChoice: countsPerChoice,
            proofDigest: proofDigest,
            timestamp: uint64(block.timestamp)
        });

        p.resultsRevealed = true;
        emit AggregatePublished(proposalIndex, countsPerChoice, proofDigest);
    }

    function getAggregateResult(uint256 proposalIndex)
        external
        view
        onlyExistingProposal(proposalIndex)
        returns (AggregateResult memory)
    {
        return _aggregateResults[proposalIndex];
    }

    function getEncryptedAggregate(uint256 proposalIndex)
        external
        view
        onlyExistingProposal(proposalIndex)
        returns (euint32[] memory)
    {
        euint32[] storage agg = _encryptedAggregates[proposalIndex];
        euint32[] memory out = new euint32[](agg.length);
        for (uint256 i = 0; i < agg.length; i++) {
            out[i] = agg[i];
        }
        return out;
    }

    function grantAggregateDecryption(uint256 proposalIndex, address user)
        external
        onlyExistingProposal(proposalIndex)
    {
        ProposalMeta storage p = _proposals[proposalIndex];
        require(block.timestamp > p.closeTime, "Voting not ended");
        require(msg.sender == p.creator, "Only creator");
        euint32[] storage agg = _encryptedAggregates[proposalIndex];
        for (uint256 i = 0; i < agg.length; i++) {
            FHE.allow(agg[i], user);
        }
    }

    function getSubmissionCount(uint256 proposalIndex) external view onlyExistingProposal(proposalIndex) returns (uint256) {
        return _totalSubmissionCount[proposalIndex];
    }

    /// @notice 查询指定用户在某提案上已使用的票数
    function getSubmissionCountByAddress(uint256 proposalIndex, address user)
        external
        view
        onlyExistingProposal(proposalIndex)
        returns (uint32)
    {
        return _addressSubmissionCount[proposalIndex][user];
    }

    /// @notice 查询某提案每地址的最大可投票数
    function getMaxSubmissionsPerAddress(uint256 proposalIndex)
        external
        view
        onlyExistingProposal(proposalIndex)
        returns (uint32)
    {
        return _maxSubmissionsPerAddress[proposalIndex];
    }
}



