# Chesserly

A simple, touch-friendly chess game designed to work in Kindle's web browser. It
is a static website: no account, installation, or internet connection after the
page has loaded is needed.

## Play

Open `index.html` in a browser, or visit the published GitHub Pages site. Choose
**Play computer** for a game against the built-in bot, or **Two players** for
pass-and-play on the same screen. In two-player mode the board automatically
turns toward the player whose move it is. Tap a piece, then its destination.
Use **Undo**, **New game**, and **Flip board** whenever you need them.

Choose **Bots** for three built-in playing strengths, or **Puzzles** to solve
short checkmate and tactic challenges with optional hints. Everything runs in
the browser; no sign-in or external game service is needed.

The game supports legal moves, check and checkmate, castling, en passant, pawn
promotion, stalemate, and common draw rules. The board and controls work with
touch, mouse, and keyboard and use no external libraries or images.

## Publish with GitHub Pages

The included workflow publishes the site whenever changes are pushed to
`main`. In the repository's **Settings → Pages**, set the build and deployment
source to **GitHub Actions**, then rerun **Publish website** from the Actions
tab (or push another commit). The site will then be available at
`https://kridhuu.github.io/Chesserly/`.

## Run locally

Open `index.html` directly, or serve the repository with any static web server.
