# Product image provenance

The pictures in [website/assets/screenshots](../website/assets/screenshots/) and
[website/assets/diagrams](../website/assets/diagrams/) show the real v0.22.4
production frontend, built from commit `f6de58b` and captured with
[capture-marketing.mjs](../scripts/capture-marketing.mjs) and
[capture-shared-writing.mjs](../scripts/capture-shared-writing.mjs). They are not
generated mockups and are not retouched.
[publish-captures.mjs](../scripts/publish-captures.mjs) converts them to WebP and
writes the size, capture time and checksum of each one, together with the version and
source commit, to [pictures.json](../website/assets/pictures.json).

The captures use the [English](../website/assets/launch-plan.md) and
[Chinese](../website/assets/launch-plan.zh-CN.md) launch plan of an invented harbour
service. Both say that they are made up. The folder, the file names, the people and
the model answers are invented too, and the selected model is named `Synthetic demo`;
no real account, credential, user folder or model output is used.

| Name | What it shows |
| --- | --- |
| `workspace`, `workspace-dark` | Folder, outline, Markdown source and finished page, in the light and the dark look at the same position |
| `workspace-phone` | The finished page beside the editor of a small window, for phones |
| `canvas`, `canvas-phone` | The diagram editor after arranging the shapes by hand, with the decision selected |
| `questions`, `questions-panel` | A question about the document with an answer marked as an example; the panel alone for the page |
| `review`, `review-window`, `review-phone` | Two suggested changes next to their original sentences |
| `shared-writing`, `shared-writing-phone` | Two people in one document, pointing at a cursor to see its owner |
| `sidebar` | The folder and the outline |
| `diagrams/` | One small drawing of each kind that can be edited on the canvas |

Windows are 1440 × 900 at two pixels per point, and diagrams use three. The Gantt plan
is shown wider than a page in the app: the script takes the app's drawing with its
styles and photographs it at 1160 pixels. The three window buttons on the page are
drawn over the pictures, at the place the Mac app has them.

Only the native file access and model responses are substituted. The editor, preview,
diagram canvas, assistant and comparison are the app's own. These pictures demonstrate
the interface; they do not verify native file operations, the quality of a model or an
installed desktop app.

## Shared writing

Two independent Chromium sessions joined a temporary collaboration service on this
computer and edited the same paragraph. The picture starts at the participant and
save-status bar. When the session header wraps to two rows, the script makes the
window taller so that the crop still ends above the footer. The invitation and creation
credentials exist only in the temporary capture session.

## Charts, icon and card

[draw-charts.mjs](../scripts/draw-charts.mjs) draws the chart and the harbour plan from
one made-up height field, so the coast, the depth lines and the printed depths agree.
They show no real place. The favicon is the app icon from
[assets](../assets/prosemap-icon.svg). The `social-` cards are photographs of the page
itself, taken by [capture-social.mjs](../scripts/capture-social.mjs).

Raw captures and verification output remain in the ignored `outputs/` directory.
Inspect every replacement picture and keep this record and the disclosures on the page
current before publishing.
