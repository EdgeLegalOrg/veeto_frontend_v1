import fileDownload from "js-file-download";

/**
 * Decodes every base64 document output before starting browser downloads so a
 * malformed or incomplete response cannot trigger partial downloads.
 */
export const downloadPreparedDocuments = (documents) => {
  if (!Array.isArray(documents) || documents.length === 0) {
    throw new Error("Incomplete document batch");
  }
  const prepared = documents.map((document) => {
    if (typeof document?.filename !== "string" || !document.filename || typeof document?.bytes !== "string" || !document.bytes) {
      throw new Error("Incomplete document response");
    }
    const binary = window.atob(document.bytes);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index++) {
      bytes[index] = binary.charCodeAt(index);
    }
    return { filename: document.filename, blob: new Blob([bytes], { type: "application/octet-stream" }) };
  });
  prepared.forEach(({ blob, filename }) => fileDownload(blob, filename));
  return prepared.length;
};
