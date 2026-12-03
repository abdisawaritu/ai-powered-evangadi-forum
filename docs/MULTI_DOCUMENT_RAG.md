# Multi-Document RAG Enhancement

## 1. Overview and Rationale

Multi-document Retrieval-Augmented Generation (RAG) is a value-added enhancement developed beyond the mandatory requirements of the Evangadi Forum project.

Learners often rely on multiple training manuals, lecture notes and technical reference documents. Finding relevant information and connecting concepts across multiple materials can be time-consuming.

This enhancement allows learners to upload, search and interact with multiple PDF documents using AI. It complements the existing question-and-answer forum by supporting independent learning, knowledge discovery and more efficient use of learning resources.

## 2. Implemented Features

- Multiple PDF uploads with sequential processing and individual upload status.
- Private document library with PDF preview and deletion.
- Individual and multiple document selection.
- Semantic search across selected documents.
- AI-generated answers grounded in retrieved document content.
- Source references with document titles and page numbers.
- Direct navigation from search results and citations to original PDF pages.
- Authentication, document ownership validation and error handling.
- Automated citation validation with controlled retry.

## 3. Technical Approach

The enhancement builds on the existing React, Express, MySQL and Google Gemini architecture.

The system extracts text from uploaded PDFs, divides it into chunks, generates vector embeddings and stores them in MySQL.

When a learner submits a question, the system retrieves relevant passages across the selected documents and provides them to Gemini as context for generating an answer with source references.

Two additional API endpoints support multi-document analysis:

| Method | Endpoint          | Purpose                                        |
| ------ | ----------------- | ---------------------------------------------- |
| POST   | `/api/rag/search` | Semantic search across selected documents      |
| POST   | `/api/rag/query`  | AI-generated answers across selected documents |

Existing single-document functionality remains supported.

## 4. Testing and Verification

Development and functional verification were completed on December 3, 2026.

| Verification                             | Result         |
| ---------------------------------------- | -------------- |
| Backend automated tests                  | 190/190 passed |
| Frontend automated tests                 | 35/35 passed   |
| Document selection tests                 | 10/10 passed   |
| Search, AI answers and source navigation | 14/14 passed   |
| Final end-to-end verification            | 5/5 passed     |
| ESLint                                   | Passed         |
| Production build                         | Passed         |
| Existing forum functionality             | Verified       |

## 5. Future Improvements

- Duplicate PDF detection using content hashing.
- Improved document chunking and retrieval quality especially for semantic search
- Improved AI answer accuracy and source verification.
- Advanced upload recovery and reconciliation.
- Frontend bundle size optimization.

These improvements are not part of the current implementation. AI-generated answers should be reviewed against their original sources.

## 6. Implementation Status

The multi-document RAG enhancement has completed development, automated testing and functional verification and is ready for team review and integration.

**Feature branch:** `feature/multi-document-rag`
