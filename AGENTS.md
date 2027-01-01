# Repository contract

- This public repository owns generic Lovelace cards, tests, public examples, research provenance, and release artifacts. It never owns household entities, dashboard configuration, credentials, heating policy, or authorization.
- All visual changes require the human owner's explicit approval of comparable before/after evidence before merge, publication or household deployment. A request about groups is not authorization to replace the control design.
- Start visual work from `docs/design-contract.md` and refine that contract in place after measured evidence. Its shared interaction principles govern every widget change: primary actions stay visible, disclosure is secondary, and names/values remain together. Do not add conversational design logs.
- Search exact upstream sources through `tools/source-workshop.mjs`. Update the locked revision, inspected paths, and adopted/rejected decisions together.
- Use fictional entities from `examples/public-entities.json`. Run `npm run privacy`; generated screenshots stay ignored. Put approved public comparisons in the pull request with `gh pr create --attach`, never in repository binaries, runtime assets, or downloadable release or CI assets.
- Run `npm run check`. Named scenarios should cover the main journey and the important failure, not every implementation branch.
- Merging a pull request that changes `dist/alx-home-widgets.js` publishes the next patch version as a stable release. Never create a release or ask the owner to approve one separately: the owner's approval of the pull request covers both. Its title becomes the release note, so say what changes for the person using the card.
- A preview proves frontend behavior only. Say in the pull request what has not been tried on a real Home Assistant. Deployments pin a version, and prove authorization, recovery and physical readback when they move that pin.
