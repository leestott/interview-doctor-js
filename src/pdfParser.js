/**
 * PDF text extraction utility.
 * Uses pdf-parse to extract text content from PDF files (CVs/resumes).
 * Works 100% offline — no external API calls.
 */
import fs from "fs";
import pdfParse from "pdf-parse";

/**
 * Extract plain text content from a PDF file.
 * @param {string} filePath – absolute path to the PDF file
 * @returns {Promise<string>} – extracted text content
 */
export async function extractTextFromPDF(filePath) {
  const buffer = fs.readFileSync(filePath);
  const data = await pdfParse(buffer);
  return data.text;
}
