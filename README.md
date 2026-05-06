# Past Paper Timer

A focused exam timer built with React and Vite for running past paper sessions question-by-question. The workflow is simple: turn a paper structure into JSON, paste it into the app, and run the session with live countdown, progress tracking, and exportable timing data.

## Demo

[Live Demo](https://idk-ar-diu.github.io/pastpaper_timer/)

## Features

- Per-question countdown with automatic advance
- Manual next-question control
- Session export with timestamps, totals, and event log
- Mini window mode for a cleaner timer view
- Local persistence through browser storage
- Built-in sample JSON and AI system prompt

## Tech Stack

- React 19
- Vite

## Local Development

```bash
npm install
npm run dev
```

Build for production:

```bash
npm run build
```

Preview the production build locally:

```bash
npm run preview
```

## JSON Input Format

Paste JSON in this shape into the setup drawer:

```json
{
  "examTitle": "Mock Exam",
  "questions": [
    { "id": "Q1", "label": "Question 1", "durationSeconds": 300 },
    { "id": "Q2", "label": "Question 2", "durationSeconds": 420 }
  ]
}
```

Rules:

- `examTitle` must be a non-empty string.
- `questions` must be a non-empty array.
- Every question needs `id`, `label`, and a positive integer `durationSeconds`.

## AI Workflow

The app expects an AI to return JSON only. A built-in prompt is included to guide that output, and you can replace it with your own prompt if needed.

Recommended flow:

1. Paste a paper outline or question list into your AI tool.
2. Ask it to return JSON in the required schema.
3. Paste the JSON into the app.
4. Start the session and export the results when finished.

## Data and Privacy

- This project has no backend.
- Session state is stored only in browser `localStorage`.
- No account, database, or server-side sync is used.

## Assets

- Notification sound: `public/sounds/mixkit-bell-notification.mp3`
- If you publish this project, make sure the sound asset usage follows its original license terms.

## License

[MIT](./LICENSE)
