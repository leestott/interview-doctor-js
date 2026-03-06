#!/usr/bin/env node
/**
 * Interview Doctor – CLI Interface.
 * Interactive terminal experience for interview preparation.
 * Uses Foundry Local + SQLite RAG, 100% offline.
 */
import { createInterface } from "readline";
import path from "path";
import fs from "fs";
import { ChatEngine } from "./chatEngine.js";
import { chunkText } from "./chunker.js";
import { extractTextFromPDF } from "./pdfParser.js";
import { config } from "./config.js";

// ANSI color codes
const C = {
  reset: "\x1b[0m",
  bold: "\x1b[1m",
  dim: "\x1b[2m",
  cyan: "\x1b[36m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  blue: "\x1b[34m",
  magenta: "\x1b[35m",
  red: "\x1b[31m",
};

function printBanner() {
  console.log(`${C.bold}${C.green}
  ___       _                  _                ____             _             
 |_ _|_ __ | |_ ___ _ ____   _(_) _____      __|  _ \\  ___   ___| |_ ___  _ __ 
  | || '_ \\| __/ _ \\ '__\\ \\ / / |/ _ \\ \\ /\\ / /| | | |/ _ \\ / __| __/ _ \\| '__|
  | || | | | ||  __/ |   \\ V /| |  __/\\ V  V / | |_| | (_) | (__| || (_) | |   
 |___|_| |_|\\__\\___|_|    \\_/ |_|\\___| \\_/\\_/  |____/ \\___/ \\___|\\__\\___/|_|   
${C.reset}
  ${C.magenta}🩺 Your AI-powered interview prep assistant${C.reset}
  ${C.dim}Powered by Foundry Local — 100% offline${C.reset}
  ${C.dim}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${C.reset}
`);
}

function ask(rl, question) {
  return new Promise((resolve) => rl.question(question, resolve));
}

async function main() {
  printBanner();

  const rl = createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  // Initialize the engine
  console.log(`  ${C.yellow}⏳ Starting Foundry Local and loading model...${C.reset}\n`);
  const engine = new ChatEngine();
  await engine.init();
  console.log();

  const store = engine.getStore();

  // Step 1: Ask for CV
  const pdfPath = (await ask(rl, `  📄 ${C.bold}Enter the path to your CV (PDF):${C.reset} `)).trim();

  if (pdfPath) {
    const absPath = path.resolve(pdfPath);
    if (!fs.existsSync(absPath)) {
      console.log(`  ${C.red}❌ File not found: ${absPath}${C.reset}`);
      rl.close();
      engine.close();
      process.exit(1);
    }

    console.log(`\n  ${C.yellow}⏳ Processing CV...${C.reset}`);
    const text = await extractTextFromPDF(absPath);

    if (!text || text.trim().length < 10) {
      console.log(`  ${C.red}❌ Could not extract text from PDF${C.reset}`);
      rl.close();
      engine.close();
      process.exit(1);
    }

    const docId = path.basename(absPath, ".pdf");
    store.removeByDocId(docId);

    const chunks = chunkText(text, config.chunkSize, config.chunkOverlap);
    for (let i = 0; i < chunks.length; i++) {
      store.insert(docId, docId.replace(/[-_]/g, " "), "CV/Resume", i, chunks[i]);
    }

    console.log(`  ${C.green}✅ CV processed: ${chunks.length} chunks indexed${C.reset}\n`);
  } else {
    const existingCount = store.count();
    if (existingCount === 0) {
      console.log(`  ${C.yellow}⚠️  No CV provided and no documents in store. Upload a CV for best results.${C.reset}\n`);
    } else {
      console.log(`  ${C.green}✅ Using ${existingCount} existing chunks in knowledge base${C.reset}\n`);
    }
  }

  // Step 2: Ask for job title
  const jobTitle = (await ask(rl, `  💼 ${C.bold}What is the job title?${C.reset} `)).trim();

  // Step 3: Ask for job level
  const jobLevel = (await ask(rl, `  📊 ${C.bold}What level is the role?${C.reset} ${C.dim}(Junior / Mid / Senior / Staff / Principal / Lead / Manager)${C.reset}: `)).trim();

  // Step 4: Optional job description text
  const jobDescChoice = (await ask(rl, `\n  📝 ${C.bold}Paste a job description?${C.reset} ${C.dim}(y/N)${C.reset}: `)).trim().toLowerCase();

  if (jobDescChoice === "y" || jobDescChoice === "yes") {
    console.log(`  ${C.dim}Paste the job description below. Type END on a new line when done:${C.reset}`);
    let jobDesc = "";
    const lines = [];
    const collectLines = () =>
      new Promise((resolve) => {
        const onLine = (line) => {
          if (line.trim() === "END") {
            rl.removeListener("line", onLine);
            resolve();
          } else {
            lines.push(line);
          }
        };
        rl.on("line", onLine);
      });
    await collectLines();
    jobDesc = lines.join("\n");

    if (jobDesc.length > 50) {
      // Ingest job description into the vector store
      store.removeByDocId("job-description");
      const jdChunks = chunkText(jobDesc, config.chunkSize, config.chunkOverlap);
      for (let i = 0; i < jdChunks.length; i++) {
        store.insert("job-description", `Job Description: ${jobTitle}`, "Job Description", i, jdChunks[i]);
      }
      console.log(`  ${C.green}✅ Job description indexed: ${jdChunks.length} chunks${C.reset}\n`);
    }
  }

  // Step 5: Generate interview questions
  console.log(`\n  ${C.yellow}🧠 Analyzing your CV and generating tailored questions...${C.reset}`);
  console.log(`  ${C.blue}🎯 Role: ${C.bold}${jobLevel}-level ${jobTitle}${C.reset}\n`);
  console.log(`  ${C.dim}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${C.reset}\n`);

  const prompt = `Generate interview questions for a ${jobLevel}-level ${jobTitle} position. 
Use the candidate's CV/resume from the retrieved context to make questions specific to their experience.
Provide 5-7 targeted questions categorised as Technical, Behavioral, or Situational.
Include a coaching tip for each question.`;

  const stream = engine.queryStream(prompt, []);
  for await (const chunk of stream) {
    if (chunk.type === "text") {
      process.stdout.write(`${C.cyan}${chunk.data}${C.reset}`);
    }
  }
  console.log("\n");

  // Step 6: Interactive follow-up
  console.log(`  ${C.dim}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${C.reset}`);
  console.log(`  ${C.magenta}💬 Ask follow-up questions, or type 'exit' to quit.${C.reset}\n`);

  const history = [];

  const promptLoop = async () => {
    while (true) {
      const input = await ask(rl, `  ${C.bold}You:${C.reset} `);
      const trimmed = input.trim();

      if (!trimmed || trimmed.toLowerCase() === "exit" || trimmed.toLowerCase() === "quit") {
        console.log(`\n  ${C.magenta}👋 Good luck with your interview! You've got this! 🍀${C.reset}\n`);
        break;
      }

      history.push({ role: "user", content: trimmed });

      process.stdout.write(`\n  ${C.cyan}`);
      let fullResponse = "";
      const stream = engine.queryStream(trimmed, history);
      for await (const chunk of stream) {
        if (chunk.type === "text") {
          process.stdout.write(chunk.data);
          fullResponse += chunk.data;
        }
      }
      process.stdout.write(`${C.reset}\n\n`);

      history.push({ role: "assistant", content: fullResponse });
    }
  };

  await promptLoop();
  rl.close();
  engine.close();
}

main().catch((err) => {
  console.error(`\n  ${C.red}Error: ${err.message}${C.reset}`);
  process.exit(1);
});
