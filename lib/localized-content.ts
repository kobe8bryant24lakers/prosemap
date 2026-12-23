import { getLocale } from './i18n.ts';
import { INITIAL_MARKDOWN } from './editor.ts';
import type { MermaidTemplate } from './mermaid-workbench.ts';

// These are built-in examples only. Existing documents and drafts are never translated.
const englishTemplates: Record<string, string> = {
  "usecase": "flowchart LR\n  %% prosemap:usecase\n  User[\"\u00abactor\u00bb User\"]\n  Admin[\"\u00abactor\u00bb Admin\"]\n  subgraph System[\"Order system\"]\n    Browse([\"Browse products\"])\n    Order([\"Place order\"])\n    Login([\"Authentication\"])\n    Coupon([\"Apply coupon\"])\n    Manage([\"Manage products\"])\n  end\n  User --- Browse\n  User --- Order\n  Admin --- Manage\n  Order -.->|\u00abinclude\u00bb| Login\n  Coupon -.->|\u00abextend\u00bb| Order",
  "package": "flowchart TB\n  %% prosemap:package\n  subgraph App[\"Application\"]\n    subgraph Presentation[\"Presentation\"]\n      Pages[\"Pages\"]\n      Controllers[\"Controllers\"]\n    end\n    subgraph Domain[\"Domain\"]\n      Services[\"Domain services\"]\n      Models[\"Domain models\"]\n    end\n    subgraph Infrastructure[\"Infrastructure\"]\n      Repository[\"Repository\"]\n      Gateway[\"External APIs\"]\n    end\n  end\n  Pages --> Controllers\n  Controllers -.->|depends on| Services\n  Services --> Models\n  Services -.->|depends on| Repository\n  Services -.->|depends on| Gateway",
  "basic-flowchart": "flowchart TD\n  Start([\"Start\"])\n  Input[\"Receive request\"]\n  Check{\"Valid?\"}\n  Process[\"Process request\"]\n  Error[\"Return error\"]\n  End([\"End\"])\n  Start --> Input\n  Input --> Check\n  Check -->|Yes| Process\n  Check -->|No| Error\n  Process --> End\n  Error --> End",
  "four-plus-one": "flowchart TB\n  Logical[\"Logical view: domain models and abstractions\"]\n  Development[\"Development view: modules and code organization\"]\n  Scenario([\"Scenarios (+1): key use cases and requirements\"])\n  Process[\"Process view: runtime, concurrency, communication\"]\n  Physical[\"Physical view: deployment and infrastructure\"]\n  Logical -->|validated by| Scenario\n  Development -->|implements| Scenario\n  Scenario -->|drives| Process\n  Scenario -->|deployed to| Physical",
  "architecture": "flowchart LR\n  Client[\"Client\"]\n  Gateway[\"API gateway\"]\n  Service[\"Business service\"]\n  Database[(\"Database\")]\n  External[\"External service\"]\n  Client --> Gateway\n  Gateway --> Service\n  Service --> Database\n  Service --> External",
  "sequence": "sequenceDiagram\n  autonumber\n  actor User as User\n  participant App as Client\n  participant API as Server\n  User->>App: Submit request\n  App->>API: Send data\n  API-->>App: Return result\n  App-->>User: Show result",
  "state": "stateDiagram-v2\n  [*] --> Draft\n  Draft --> InReview: Submit\n  InReview --> Published: Approve\n  InReview --> Draft: Reject\n  Published --> [*]",
  "class": "classDiagram\n  class User {\n    +String id\n    +String name\n    +signIn()\n  }\n  class Order {\n    +String id\n    +create()\n  }\n  User \"1\" --> \"many\" Order : creates",
  "er": "erDiagram\n  USER ||--o{ ORDER : creates\n  USER {\n    string id PK\n    string name\n  }\n  ORDER {\n    string id PK\n    string user_id FK\n    decimal amount\n  }",
  "mindmap": "mindmap\n  root((Product planning))\n    User value\n      Core problems\n      Target audience\n    Product capabilities\n      MVP\n      Future iterations\n    Delivery plan\n      Milestones\n      Risks",
  "gantt": "gantt\n  title Project plan\n  dateFormat YYYY-MM-DD\n  section Design\n  Requirements :done, req, 2026-01-01, 3d\n  Solution design :design, after req, 5d\n  section Development\n  Core development :dev, after design, 8d\n  Release :milestone, after dev, 1d"
};

export function templateSource(template: MermaidTemplate): string {
  return getLocale() === 'en' ? (englishTemplates[template.id] ?? template.source) : template.source;
}

const englishWelcome = `# Turn complex ideas into clear writing

ProseMap is a quiet place to write Markdown and draw diagrams. Write on one side, see the page on the other, and keep everything in plain files.

> AI suggestions never change your text until you accept them.

## How it fits together

\`\`\`mermaid
flowchart LR
  A[Write] --> B{Need AI help?}
  B -- No --> D[Save]
  B -- Yes --> C[Review suggestion]
  C --> D
\`\`\`

## Get started

- Open the menu beside the document name to start a new document, or to open a file or a folder.
- Choose **Diagram** above the text to add a diagram. **Edit** on a diagram opens it on a canvas, where you can drag, resize and rename its parts.
- Open the **AI assistant** to change a passage or ask about the document. You review every suggestion before it is applied.
- Switch between **Write**, **Split** and **Read** at the top, and drag the line between the panes to change their width.
- Choose a light or dark appearance and your language in **Settings**.

| Feature | Status |
| --- | --- |
| GitHub Flavored Markdown | Ready |
| Live Mermaid diagrams | Ready |
| AI from OpenAI-compatible services or Claude | Connect a model in Settings |
`;

export function initialDocument(): string {
  return getLocale() === 'en' ? englishWelcome : INITIAL_MARKDOWN;
}
