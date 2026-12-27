import { mime } from ".";

describe("test mime", () => {
  it("is synchronously loaded offline without network calls", async () => {
    expect(mime.loaded).toBe(true);
    await expect(mime.load()).resolves.toBeUndefined();
    expect(mime.loaded).toBe(true);
  });

  it("lookupMime by ext", () => {
    expect(mime.lookupMimeType("pdf")).toContain("application/pdf");
    expect(mime.lookupMimeType("heic")).toContain("image/heic");
    expect(mime.lookupMimeType("docx")).toContain(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    );
    expect(mime.lookupMimeType("nonexistent-ext-xyz")).toEqual([]);
  });

  it("lookupExt by mime", () => {
    expect(mime.lookupExtensions("application/pdf")).toContain("pdf");
    expect(mime.lookupExtensions("image/heic")).toContain("heic");
    expect(mime.lookupExtensions("application/x-nonexistent-mime")).toEqual([]);
  });
});
