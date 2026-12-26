import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import SpotlightEditorTab from "../SpotlightEditorTab";
import KnowledgeTab from "../KnowledgeTab";
import { sanitizeSpotlightText } from "@/lib/sanitizeText";

const mockRetryDocument = vi.fn();
const mockUploadPastedText = vi.fn();

vi.mock("@/hooks/useDocuments", () => ({
  useDocuments: () => ({
    documents: [
      {
        id: "doc-ready",
        project_id: "proj-1",
        document_group_id: "grp-1",
        uploaded_by: "user-1",
        original_filename: "pricing.pdf",
        storage_path: "p/pricing.pdf",
        mime_type: "application/pdf",
        source_type: "FILE",
        index_status: "READY",
        index_error: null,
        version: 1,
        is_active: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      {
        id: "doc-failed",
        project_id: "proj-1",
        document_group_id: "grp-2",
        uploaded_by: "user-1",
        original_filename: "broken.pdf",
        storage_path: "p/broken.pdf",
        mime_type: "application/pdf",
        source_type: "FILE",
        index_status: "FAILED",
        index_error: "PDF extraction failed: corrupt PDF",
        version: 1,
        is_active: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    ],
    loading: false,
    uploading: false,
    error: null,
    fetchDocuments: vi.fn(),
    uploadDocument: vi.fn(),
    uploadPastedText: mockUploadPastedText,
    retryDocument: mockRetryDocument,
    replaceDocument: vi.fn(),
    deleteDocument: vi.fn(),
    renameDocument: vi.fn(),
    refreshKnowledge: vi.fn(),
  }),
}));

describe("Part 4 Spotlight Editor, Sanitizer & Knowledge Base UI", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("strips script tags, event handlers, and javascript URIs cleanly", () => {
    const dirty = `Hello <script>alert(1)</script> world <img src=x onerror="steal()"> [click](javascript:alert(2))`;
    const clean = sanitizeSpotlightText(dirty);
    expect(clean.toLowerCase()).not.toContain("<script");
    expect(clean.toLowerCase()).not.toContain("onerror=");
    expect(clean.toLowerCase()).not.toContain("javascript:");
    expect(clean).toContain("Hello");
    expect(clean).toContain("world");
  });

  it("renders KnowledgeTab with Ready, Failed, Retry Indexing and Paste Text toggle", () => {
    render(
      <MemoryRouter>
        <KnowledgeTab projectId="proj-1" />
      </MemoryRouter>
    );
    expect(screen.getByText("Ready")).toBeInTheDocument();
    expect(screen.getByText("Failed")).toBeInTheDocument();
    expect(screen.getByText("Retry Indexing")).toBeInTheDocument();
    expect(screen.getByText("Paste Text")).toBeInTheDocument();
  });

  it("allows editing headings in SpotlightEditorTab", () => {
    render(
      <MemoryRouter>
        <SpotlightEditorTab
          projectTitle="Acme AI"
          onTitleChange={vi.fn()}
          coverImage={null}
          uploadingCover={false}
          onCoverImageUpload={vi.fn()}
          onRemoveCoverImage={vi.fn()}
          sections={[
            { id: "sec-custom", title: "Problem", sectionTitle: "The Problem", content: "Details", type: "text" },
            { id: "vid-1", title: "Video", content: "", type: "video", videoUrl: "https://example.com/v.mp4" },
          ]}
          setSections={vi.fn()}
          onSectionImageUpload={vi.fn()}
          onSectionVideoUpload={vi.fn()}
          interestTags={[]}
          setInterestTags={vi.fn()}
        />
      </MemoryRouter>
    );
    expect(screen.getByDisplayValue("The Problem")).toBeInTheDocument();
  });
});
