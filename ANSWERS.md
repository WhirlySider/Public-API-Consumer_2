# Answers

## 1. How do you run it?

Install dependencies with `npm install`, then start the server with `npm start`. Open http://localhost:3000 after the server prints its listening message.

## 2. Why this stack?

I used Node.js with Express because it is already available in the repo, it is lightweight for a single-page API consumer, and it makes it easy to proxy and validate requests before they hit the browser. A worse choice would have been a heavier full-stack framework or a database-backed app, because the task only needed a reliable public-API consumer and extra infrastructure would have added failure points without improving the result.

## 3. One real edge case

The server rejects empty searches before calling the public API in [server.js](server.js#L186). Without that check, the app would send a useless request to REST Countries, then show a slower and less helpful upstream error instead of a direct validation message.

## 4. AI usage

I used GitHub Copilot in this chat session to help draft the Express server, the front-end UI, the README, and this answers file. I also used the workspace search/read tools to inspect the existing project structure before rewriting it. One thing I changed from the AI output was the UI layout: I replaced a more generic dashboard-style draft with a tighter hero/search/compare flow because the first version did not feel focused enough for the task.

## 5. Honest gap

The biggest gap is that the app still relies on a live public API, so if the API is completely offline the project cannot show cached historical data. With another day, I would add offline fallback storage and a small test suite around the API routes.
