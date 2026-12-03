# In-app messages and dialogs instead of browser pop-ups

`alert`, `confirm` and `prompt` (about 140 calls in 27 files) blocked the page and looked like a browser
warning rather than the app (and how they behave in the iOS app's web view is up to the web view;
check). Decided: every message and question goes through
`frontend/src/ui/dialogs.js` (`notify` for toasts, `confirm` and `ask` which return promises), drawn
by one `<DialogHost />`: a bottom sheet on phones, a centred dialog on wider screens. Dialogs queue
and show one at a time; destructive confirms start focused on Cancel.

## Consequences

- Code must never call `window.alert/confirm/prompt`; `await confirm(...)` replaces `if (confirm(...))`.
- Because `confirm` is async, a handler that asks must be async too, and must re-check state after the
  answer (the screen may have changed meanwhile).
