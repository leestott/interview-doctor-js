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

  // Validate PDF magic bytes (%PDF)
  if (buffer.length < 4 || buffer.subarray(0, 4).toString() !== "%PDF") {
    throw new Error("Invalid PDF file");
  }

  const data = await pdfParse(buffer);
  if (!data.text || data.text.trim().length === 0) {
    throw new Error("No text could be extracted from PDF");
  }
  return data.text;
}
