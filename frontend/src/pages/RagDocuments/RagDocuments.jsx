import DocumentLibrary from "../../components/RagDocumentLibrary/DocumentLibrary";
import RagReader from "../../components/RagReader/RagReader";

import { useState } from "react";

export default function RagDocuments() {
  const [activeDocument, setActiveDocument] = useState(null);

  return (
    <DocumentLibrary
      activeDocumentId={activeDocument?.documentId}
      onSelectDocument={setActiveDocument}
    >
      <RagReader document={activeDocument} />
    </DocumentLibrary>
  );
}
