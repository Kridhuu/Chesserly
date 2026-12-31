(function () {
  "use strict";

  var GLYPHS = {
    K: "\u2654", Q: "\u2655", R: "\u2656", B: "\u2657", N: "\u2658", P: "\u2659",
    k: "\u265A", q: "\u265B", r: "\u265C", b: "\u265D", n: "\u265E", p: "\u265F"
  };
  var PROMOTIONS = ["q", "r", "b", "n"];
  var VALUES = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
  var BOTS = [
    { name: "Pip", depth: 0 },
    { name: "Marlow", depth: 1 },
    { name: "Vera", depth: 2 }
  ];
  var PUZZLES = [
    {
      title: "A queen's touch",
      description: "White to move. Find checkmate in one.",
      hint: "The queen can land beside the black king, protected by your king.",
      fen: "7k/5Q2/6K1/8/8/8/8/8 w - - 0 1",
      from: "f7",
      to: "g7",
      promotion: null
    },
    {
      title: "Royal escort",
      description: "White to move. Find checkmate in one.",
      hint: "Move your queen next to the king. Your king protects its landing square.",
      fen: "k7/2Q5/1K6/8/8/8/8/8 w - - 0 1",
      from: "c7",
      to: "b7",
      promotion: null
    },
    {
      title: "Stop the check",
      description: "White is in check. Find the move that wins the attacking queen.",
      hint: "Your rook can travel up the open a-file and capture the checking piece.",
      fen: "q6k/8/8/8/8/8/8/R6K w - - 0 1",
      from: "a1",
      to: "a8",
      promotion: null
    }
  ];
  var boardElement = document.getElementById("board");
  var statusElement = document.getElementById("game-status");
  var moveListElement = document.getElementById("move-list");
  var moveCountElement = document.getElementById("move-count");
  var undoButton = document.getElementById("undo");
  var promotionElement = document.getElementById("promotion");
  var computerModeButton = document.getElementById("computer-mode");
  var friendModeButton = document.getElementById("friend-mode");
  var computerMode = true;
  var activeView = "play";
  var botLevel = 1;
  var puzzleActive = false;
  var puzzleIndex = 0;
  var puzzlesSolved = 0;
  var puzzleSolved = false;
  var puzzleFeedback = "";
  var puzzleHintShown = false;
  var flipped = false;
  var state;
  var selected = null;
  var selectedMoves = [];
  var lastMove = null;
  var history = [];
  var pendingPromotion = null;
  var computerTimer = null;
  var thinking = false;
  var gameOver = false;

  function initialState() {
    return {
      board: [
        "r", "n", "b", "q", "k", "b", "n", "r",
        "p", "p", "p", "p", "p", "p", "p", "p",
        null, null, null, null, null, null, null, null,
        null, null, null, null, null, null, null, null,
        null, null, null, null, null, null, null, null,
        null, null, null, null, null, null, null, null,
        "P", "P", "P", "P", "P", "P", "P", "P",
        "R", "N", "B", "Q", "K", "B", "N", "R"
      ],
      turn: "w",
      castling: { K: true, Q: true, k: true, q: true },
      ep: null,
      halfmove: 0,
      fullmove: 1
    };
  }

  function squareFromName(name) {
    return (8 - Number(name.charAt(1))) * 8 + "abcdefgh".indexOf(name.charAt(0));
  }

  function stateFromFen(fen) {
    var fields = fen.split(" ");
    var rows = fields[0].split("/");
    var board = [];
    for (var r = 0; r < rows.length; r += 1) {
      for (var c = 0; c < rows[r].length; c += 1) {
        var token = rows[r].charAt(c);
        if (token >= "1" && token <= "8") {
          var emptySquares = Number(token);
          for (var empty = 0; empty < emptySquares; empty += 1) board.push(null);
        } else {
          board.push(token);
        }
      }
    }
    var rights = fields[2];
    return {
      board: board,
      turn: fields[1],
      castling: {
        K: rights.indexOf("K") !== -1,
        Q: rights.indexOf("Q") !== -1,
        k: rights.indexOf("k") !== -1,
        q: rights.indexOf("q") !== -1
      },
      ep: fields[3] === "-" ? null : squareFromName(fields[3]),
      halfmove: Number(fields[4]) || 0,
      fullmove: Number(fields[5]) || 1
    };
  }

  function colorOf(piece) {
    if (!piece) return null;
    return piece === piece.toUpperCase() ? "w" : "b";
  }

  function other(color) {
    return color === "w" ? "b" : "w";
  }

  function fileOf(square) {
    return square % 8;
  }

  function rankOf(square) {
    return Math.floor(square / 8);
  }

  function squareName(square) {
    return "abcdefgh".charAt(fileOf(square)) + (8 - rankOf(square));
  }

  function findKing(position, color) {
    var king = color === "w" ? "K" : "k";
    for (var i = 0; i < 64; i += 1) {
      if (position.board[i] === king) return i;
    }
    return -1;
  }

  function isAttacked(position, target, byColor) {
    var board = position.board;
    var targetFile = fileOf(target);
    var targetRank = rankOf(target);
    var pawn = byColor === "w" ? "P" : "p";
    var pawnSourceRank = targetRank + (byColor === "w" ? 1 : -1);
    var pawnSources = [targetFile - 1, targetFile + 1];
    var i;

    for (i = 0; i < pawnSources.length; i += 1) {
      if (pawnSources[i] >= 0 && pawnSources[i] < 8 &&
          board[pawnSourceRank * 8 + pawnSources[i]] === pawn) return true;
    }

    var knight = byColor === "w" ? "N" : "n";
    var knightSteps = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
    for (i = 0; i < knightSteps.length; i += 1) {
      var nf = targetFile + knightSteps[i][1];
      var nr = targetRank + knightSteps[i][0];
      if (nf >= 0 && nf < 8 && nr >= 0 && nr < 8 && board[nr * 8 + nf] === knight) return true;
    }

    var king = byColor === "w" ? "K" : "k";
    for (var df = -1; df <= 1; df += 1) {
      for (var dr = -1; dr <= 1; dr += 1) {
        if (df === 0 && dr === 0) continue;
        var kf = targetFile + df;
        var kr = targetRank + dr;
        if (kf >= 0 && kf < 8 && kr >= 0 && kr < 8 && board[kr * 8 + kf] === king) return true;
      }
    }

    var directions = [
      [-1, 0, "rq"], [1, 0, "rq"], [0, -1, "rq"], [0, 1, "rq"],
      [-1, -1, "bq"], [-1, 1, "bq"], [1, -1, "bq"], [1, 1, "bq"]
    ];
    for (i = 0; i < directions.length; i += 1) {
      var direction = directions[i];
      var f = targetFile + direction[1];
      var r = targetRank + direction[0];
      while (f >= 0 && f < 8 && r >= 0 && r < 8) {
        var piece = board[r * 8 + f];
        if (piece) {
          if (colorOf(piece) === byColor) {
            var kind = piece.toLowerCase();
            if (direction[2].indexOf(kind) !== -1) return true;
          }
          break;
        }
        f += direction[1];
        r += direction[0];
      }
    }
    return false;
  }

  function addPawnMove(moves, from, to, piece, extra) {
    var finalRank = colorOf(piece) === "w" ? 0 : 7;
    var move = { from: from, to: to };
    if (extra) {
      for (var key in extra) {
        if (Object.prototype.hasOwnProperty.call(extra, key)) move[key] = extra[key];
      }
    }
    if (rankOf(to) === finalRank) {
      for (var i = 0; i < PROMOTIONS.length; i += 1) {
        var promoted = { from: from, to: to, promotion: PROMOTIONS[i] };
        if (extra && extra.enPassant) promoted.enPassant = true;
        moves.push(promoted);
      }
    } else {
      moves.push(move);
    }
  }

  function pseudoMoves(position, from) {
    var board = position.board;
    var piece = board[from];
    var color = colorOf(piece);
    if (!piece || color !== position.turn) return [];
    var kind = piece.toLowerCase();
    var file = fileOf(from);
    var rank = rankOf(from);
    var moves = [];
    var steps;
    var i;

    function addIfAvailable(f, r) {
      if (f < 0 || f > 7 || r < 0 || r > 7) return false;
      var to = r * 8 + f;
      if (!board[to]) {
        moves.push({ from: from, to: to });
        return true;
      }
      if (colorOf(board[to]) !== color && board[to].toLowerCase() !== "k") {
        moves.push({ from: from, to: to });
      }
      return false;
    }

    if (kind === "p") {
      var forward = color === "w" ? -1 : 1;
      var startRank = color === "w" ? 6 : 1;
      var nextRank = rank + forward;
      if (nextRank >= 0 && nextRank < 8 && !board[nextRank * 8 + file]) {
        addPawnMove(moves, from, nextRank * 8 + file, piece);
        var doubleRank = rank + forward * 2;
        if (rank === startRank && !board[doubleRank * 8 + file]) {
          moves.push({ from: from, to: doubleRank * 8 + file, doublePawn: true });
        }
      }
      for (var df = -1; df <= 1; df += 2) {
        var captureFile = file + df;
        if (captureFile < 0 || captureFile > 7 || nextRank < 0 || nextRank > 7) continue;
        var captureSquare = nextRank * 8 + captureFile;
        if (board[captureSquare] && colorOf(board[captureSquare]) === other(color) &&
            board[captureSquare].toLowerCase() !== "k") {
          addPawnMove(moves, from, captureSquare, piece);
        } else if (position.ep === captureSquare) {
          addPawnMove(moves, from, captureSquare, piece, { enPassant: true });
        }
      }
      return moves;
    }

    if (kind === "n") {
      steps = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
      for (i = 0; i < steps.length; i += 1) addIfAvailable(file + steps[i][1], rank + steps[i][0]);
      return moves;
    }

    if (kind === "k") {
      for (var kf = -1; kf <= 1; kf += 1) {
        for (var kr = -1; kr <= 1; kr += 1) {
          if (kf !== 0 || kr !== 0) addIfAvailable(file + kf, rank + kr);
        }
      }
      var home = color === "w" ? 60 : 4;
      var enemy = other(color);
      if (from === home && !isAttacked(position, home, enemy)) {
        var kingSide = color === "w" ? "K" : "k";
        var queenSide = color === "w" ? "Q" : "q";
        var rook = color === "w" ? "R" : "r";
        if (position.castling[kingSide] && board[home + 3] === rook &&
            !board[home + 1] && !board[home + 2] &&
            !isAttacked(position, home + 1, enemy) && !isAttacked(position, home + 2, enemy)) {
          moves.push({ from: from, to: home + 2, castle: "king" });
        }
        if (position.castling[queenSide] && board[home - 4] === rook &&
            !board[home - 1] && !board[home - 2] && !board[home - 3] &&
            !isAttacked(position, home - 1, enemy) && !isAttacked(position, home - 2, enemy)) {
          moves.push({ from: from, to: home - 2, castle: "queen" });
        }
      }
      return moves;
    }

    if (kind === "b" || kind === "r" || kind === "q") {
      steps = [];
      if (kind !== "b") steps = steps.concat([[-1, 0], [1, 0], [0, -1], [0, 1]]);
      if (kind !== "r") steps = steps.concat([[-1, -1], [-1, 1], [1, -1], [1, 1]]);
      for (i = 0; i < steps.length; i += 1) {
        var f = file + steps[i][1];
        var r = rank + steps[i][0];
        while (f >= 0 && f < 8 && r >= 0 && r < 8) {
          if (!addIfAvailable(f, r)) break;
          f += steps[i][1];
          r += steps[i][0];
        }
      }
    }
    return moves;
  }

  function applyMove(position, move) {
    var next = {
      board: position.board.slice(),
      turn: other(position.turn),
      castling: {
        K: position.castling.K, Q: position.castling.Q,
        k: position.castling.k, q: position.castling.q
      },
      ep: null,
      halfmove: position.halfmove + 1,
      fullmove: position.fullmove + (position.turn === "b" ? 1 : 0)
    };
    var piece = next.board[move.from];
    var captured = next.board[move.to];
    if (move.enPassant) {
      captured = next.board[move.to + (position.turn === "w" ? 8 : -8)];
      next.board[move.to + (position.turn === "w" ? 8 : -8)] = null;
    }
    next.board[move.from] = null;
    next.board[move.to] = move.promotion
      ? (position.turn === "w" ? move.promotion.toUpperCase() : move.promotion)
      : piece;

    if (move.castle) {
      var rookFrom = move.castle === "king" ? move.from + 3 : move.from - 4;
      var rookTo = move.castle === "king" ? move.from + 1 : move.from - 1;
      next.board[rookTo] = next.board[rookFrom];
      next.board[rookFrom] = null;
    }

    if (piece.toLowerCase() === "k") {
      if (position.turn === "w") {
        next.castling.K = false;
        next.castling.Q = false;
      } else {
        next.castling.k = false;
        next.castling.q = false;
      }
    }
    if (piece.toLowerCase() === "r") {
      if (move.from === 63) next.castling.K = false;
      if (move.from === 56) next.castling.Q = false;
      if (move.from === 7) next.castling.k = false;
      if (move.from === 0) next.castling.q = false;
    }
    if (captured && captured.toLowerCase() === "r") {
      if (move.to === 63) next.castling.K = false;
      if (move.to === 56) next.castling.Q = false;
      if (move.to === 7) next.castling.k = false;
      if (move.to === 0) next.castling.q = false;
    }
    if (move.doublePawn) next.ep = (move.from + move.to) / 2;
    if (piece.toLowerCase() === "p" || captured) next.halfmove = 0;
    return next;
  }

  function legalMoves(position, from) {
    var moves = [];
    var start = typeof from === "number" ? from : 0;
    var end = typeof from === "number" ? from + 1 : 64;
    for (var square = start; square < end; square += 1) {
      if (colorOf(position.board[square]) !== position.turn) continue;
      var candidates = pseudoMoves(position, square);
      for (var i = 0; i < candidates.length; i += 1) {
        var next = applyMove(position, candidates[i]);
        var kingSquare = findKing(next, position.turn);
        if (kingSquare !== -1 && !isAttacked(next, kingSquare, next.turn)) moves.push(candidates[i]);
      }
    }
    return moves;
  }

  function positionKey(position) {
    var castling = "";
    if (position.castling.K) castling += "K";
    if (position.castling.Q) castling += "Q";
    if (position.castling.k) castling += "k";
    if (position.castling.q) castling += "q";
    return position.board.map(function (piece) { return piece || "."; }).join("") +
      position.turn + castling + (position.ep === null ? "-" : position.ep);
  }

  function isInsufficientMaterial(position) {
    var pieces = [];
    for (var i = 0; i < 64; i += 1) {
      var piece = position.board[i];
      if (piece && piece.toLowerCase() !== "k") pieces.push({ piece: piece.toLowerCase(), square: i });
    }
    if (pieces.length === 0) return true;
    if (pieces.length === 1 && (pieces[0].piece === "b" || pieces[0].piece === "n")) return true;
    if (pieces.length === 2 && pieces[0].piece === "b" && pieces[1].piece === "b" &&
        (fileOf(pieces[0].square) + rankOf(pieces[0].square)) % 2 ===
        (fileOf(pieces[1].square) + rankOf(pieces[1].square)) % 2) return true;
    return false;
  }

  function repetitionCount(position) {
    var key = positionKey(position);
    var count = 1;
    for (var i = 0; i < history.length; i += 1) {
      if (positionKey(history[i].state) === key) count += 1;
    }
    return count;
  }

  function gameResult(position) {
    var moves = legalMoves(position);
    var kingSquare = findKing(position, position.turn);
    var check = isAttacked(position, kingSquare, other(position.turn));
    if (moves.length === 0) {
      return check ? { over: true, message: (position.turn === "w" ? "Black" : "White") + " wins by checkmate." }
        : { over: true, message: "Draw by stalemate." };
    }
    if (position.halfmove >= 100) return { over: true, message: "Draw by the 50-move rule." };
    if (repetitionCount(position) >= 3) return { over: true, message: "Draw by threefold repetition." };
    if (isInsufficientMaterial(position)) return { over: true, message: "Draw — not enough material." };
    return { over: false, check: check };
  }

  function describeStatus(position, result) {
    if (puzzleActive) {
      if (puzzleSolved) return "Puzzle solved!";
      if (puzzleFeedback) return puzzleFeedback;
      if (result.check) return "Find a way out of check.";
      return "Find the best move.";
    }
    if (result.over) return result.message;
    var side = position.turn === "w" ? "White" : "Black";
    if (computerMode && position.turn === "b") {
      return thinking ? BOTS[botLevel].name + " is thinking…" : BOTS[botLevel].name + " to move";
    }
    if (result.check) return side + " is in check.";
    if (position.turn === "w") return computerMode ? "Your move — White" : "White to move";
    return computerMode ? "Computer to move" : "Black to move";
  }

  function sameMove(a, b) {
    return a.from === b.from && a.to === b.to && a.promotion === b.promotion;
  }

  function moveNotation(position, move, allMoves, next) {
    if (move.castle === "king") return castleNotation(next, "O-O");
    if (move.castle === "queen") return castleNotation(next, "O-O-O");
    var piece = position.board[move.from];
    var kind = piece.toLowerCase();
    var capture = !!position.board[move.to] || !!move.enPassant;
    var text = kind === "p" ? "" : piece.toUpperCase();
    if (kind === "p" && capture) text += "abcdefgh".charAt(fileOf(move.from));
    if (kind !== "p") {
      var rivals = [];
      for (var i = 0; i < allMoves.length; i += 1) {
        if (allMoves[i].from !== move.from && allMoves[i].to === move.to &&
            position.board[allMoves[i].from] &&
            position.board[allMoves[i].from].toLowerCase() === kind) rivals.push(allMoves[i]);
      }
      if (rivals.length) {
        var sameFile = false;
        var sameRank = false;
        for (i = 0; i < rivals.length; i += 1) {
          if (fileOf(rivals[i].from) === fileOf(move.from)) sameFile = true;
          if (rankOf(rivals[i].from) === rankOf(move.from)) sameRank = true;
        }
        if (!sameFile) text += "abcdefgh".charAt(fileOf(move.from));
        else if (!sameRank) text += (8 - rankOf(move.from));
        else text += squareName(move.from);
      }
    }
    if (capture) text += "x";
    text += squareName(move.to);
    if (move.promotion) text += "=" + move.promotion.toUpperCase();
    var result = gameResult(next);
    if (result.over && result.message.indexOf("checkmate") !== -1) text += "#";
    else if (result.check) text += "+";
    return text;
  }

  function castleNotation(position, notation) {
    var result = gameResult(position);
    if (result.over && result.message.indexOf("checkmate") !== -1) return notation + "#";
    return result.check ? notation + "+" : notation;
  }

  function evaluate(position) {
    var score = 0;
    for (var i = 0; i < 64; i += 1) {
      var piece = position.board[i];
      if (!piece) continue;
      var value = VALUES[piece.toLowerCase()];
      var sign = colorOf(piece) === "w" ? 1 : -1;
      var center = 3.5 - (Math.abs(fileOf(i) - 3.5) + Math.abs(rankOf(i) - 3.5)) / 2;
      score += sign * (value + (piece.toLowerCase() === "p" ? center * 4 : center * 2));
    }
    return score;
  }

  function search(position, depth, alpha, beta) {
    var moves = legalMoves(position);
    var kingSquare = findKing(position, position.turn);
    var check = isAttacked(position, kingSquare, other(position.turn));
    if (moves.length === 0) {
      if (check) return position.turn === "w" ? -100000 - depth : 100000 + depth;
      return 0;
    }
    if (depth === 0) return evaluate(position);
    var maximizing = position.turn === "w";
    var best = maximizing ? -Infinity : Infinity;
    for (var i = 0; i < moves.length; i += 1) {
      var score = search(applyMove(position, moves[i]), depth - 1, alpha, beta);
      if (maximizing) {
        if (score > best) best = score;
        if (best > alpha) alpha = best;
      } else {
        if (score < best) best = score;
        if (best < beta) beta = best;
      }
      if (beta <= alpha) break;
    }
    return best;
  }

  function chooseComputerMove(position) {
    var moves = legalMoves(position);
    var bestScore = Infinity;
    var bestMoves = [];
    for (var i = 0; i < moves.length; i += 1) {
      var score = search(applyMove(position, moves[i]), BOTS[botLevel].depth, -Infinity, Infinity);
      if (score < bestScore) {
        bestScore = score;
        bestMoves = [moves[i]];
      } else if (score === bestScore) {
        bestMoves.push(moves[i]);
      }
    }
    return bestMoves[Math.floor(Math.random() * bestMoves.length)];
  }

  function renderBoard() {
    var html = "";
    var checkedKing = -1;
    var king = findKing(state, state.turn);
    if (king !== -1 && isAttacked(state, king, other(state.turn))) checkedKing = king;
    for (var displayRow = 0; displayRow < 8; displayRow += 1) {
      for (var displayFile = 0; displayFile < 8; displayFile += 1) {
        var row = flipped ? 7 - displayRow : displayRow;
        var file = flipped ? 7 - displayFile : displayFile;
        var square = row * 8 + file;
        var piece = state.board[square];
        var classes = ["square", (row + file) % 2 === 0 ? "light" : "dark"];
        if (selected === square) classes.push("selected");
        if (lastMove && (lastMove.from === square || lastMove.to === square)) classes.push("last-move");
        if (checkedKing === square) classes.push("in-check");
        var legalTarget = false;
        var captureTarget = false;
        for (var m = 0; m < selectedMoves.length; m += 1) {
          if (selectedMoves[m].to === square) {
            legalTarget = true;
            if (state.board[square] || selectedMoves[m].enPassant) captureTarget = true;
          }
        }
        var label = squareName(square) + (piece ? ", " + (colorOf(piece) === "w" ? "white " : "black ") +
          pieceName(piece) : ", empty");
        html += '<button class="' + classes.join(" ") + '" type="button" data-square="' +
          square + '" aria-label="' + label + '">';
        if (piece) html += '<span class="piece" aria-hidden="true">' + GLYPHS[piece] + "</span>";
        if (legalTarget) html += captureTarget ? '<span class="legal-capture" aria-hidden="true"></span>'
          : '<span class="legal-dot" aria-hidden="true"></span>';
        if ((!flipped && file === 0) || (flipped && file === 7)) {
          html += '<span class="coordinate rank-coordinate" aria-hidden="true">' + (8 - row) + "</span>";
        }
        if ((!flipped && row === 7) || (flipped && row === 0)) {
          html += '<span class="coordinate file-coordinate" aria-hidden="true">' + "abcdefgh".charAt(file) + "</span>";
        }
        html += "</button>";
      }
    }
    boardElement.innerHTML = html;
    boardElement.setAttribute("aria-busy", thinking ? "true" : "false");
  }

  function pieceName(piece) {
    var names = { k: "king", q: "queen", r: "rook", b: "bishop", n: "knight", p: "pawn" };
    return names[piece.toLowerCase()];
  }

  function renderMoves() {
    if (!history.length) {
      moveListElement.innerHTML = '<li class="empty-moves">Your moves will appear here.</li>';
      moveCountElement.textContent = "0";
      return;
    }
    var html = "";
    for (var i = 0; i < history.length; i += 2) {
      html += '<li class="move-number">' + (Math.floor(i / 2) + 1) + ".</li>";
      html += "<li>" + history[i].notation + "</li>";
      html += "<li>" + (history[i + 1] ? history[i + 1].notation : "") + "</li>";
    }
    moveListElement.innerHTML = html;
    moveListElement.scrollTop = moveListElement.scrollHeight;
    moveCountElement.textContent = String(history.length);
  }

  function renderPlayers() {
    var topColor = flipped ? "w" : "b";
    var bottomColor = other(topColor);
    var colors = [topColor, bottomColor];
    var pieces = ["top-player-piece", "bottom-player-piece"];
    var names = ["top-player-name", "bottom-player-name"];
    var labels = ["top-player-color", "bottom-player-color"];
    for (var i = 0; i < colors.length; i += 1) {
      var color = colors[i];
      var name = puzzleActive ? (color === "w" ? "You" : "Puzzle") :
        (computerMode ? (color === "w" ? "You" : BOTS[botLevel].name) : (color === "w" ? "White" : "Black"));
      var piece = document.getElementById(pieces[i]);
      piece.textContent = color === "w" ? GLYPHS.K : GLYPHS.k;
      piece.className = "player-piece" + (color === "w" ? " white-piece" : "");
      document.getElementById(names[i]).textContent = name;
      document.getElementById(labels[i]).textContent = color === "w" ? "WHITE" : "BLACK";
    }
  }

  function renderPuzzle() {
    var puzzle = PUZZLES[puzzleIndex];
    document.getElementById("puzzle-title").textContent = puzzle.title;
    document.getElementById("puzzle-description").textContent = puzzle.description;
    var hint = document.getElementById("puzzle-hint");
    hint.textContent = puzzle.hint;
    hint.hidden = !puzzleHintShown;
    document.getElementById("puzzle-feedback").textContent =
      puzzleSolved ? "Nice work — puzzle solved." : puzzleFeedback;
    document.getElementById("puzzle-progress").textContent =
      "Puzzle " + (puzzleIndex + 1) + " of " + PUZZLES.length + " · " + puzzlesSolved + " solved";
    document.getElementById("show-hint").textContent = puzzleHintShown ? "Hide hint" : "Show hint";
    var html = "";
    for (var i = 0; i < history.length; i += 1) html += "<li>" + history[i].notation + "</li>";
    document.getElementById("puzzle-move-list").innerHTML = html || "<li>Make your move on the board.</li>";
  }

  function renderView() {
    document.getElementById("game").hidden = activeView === "bots";
    document.getElementById("bot-library").hidden = activeView !== "bots";
    document.getElementById("play-panel").hidden = activeView !== "play";
    document.getElementById("puzzle-panel").hidden = activeView !== "puzzles";
    document.getElementById("moves-section").hidden = activeView !== "play";
    document.getElementById("puzzle-moves-section").hidden = activeView !== "puzzles";
    document.getElementById("panel-eyebrow").textContent =
      activeView === "puzzles" ? "PUZZLE TRAINER" : "YOUR NEXT MOVE";
    var navigation = document.querySelectorAll("[data-view]");
    for (var i = 0; i < navigation.length; i += 1) {
      var active = navigation[i].getAttribute("data-view") === activeView;
      navigation[i].className = "nav-button" + (active ? " active" : "");
      if (active) navigation[i].setAttribute("aria-current", "page");
      else navigation[i].removeAttribute("aria-current");
    }
    var botCards = document.querySelectorAll(".bot-card");
    for (i = 0; i < botCards.length; i += 1) {
      var selectedBot = Number(botCards[i].getAttribute("data-level")) === botLevel;
      botCards[i].className = "bot-card" + (selectedBot ? " selected" : "");
      botCards[i].setAttribute("aria-pressed", selectedBot ? "true" : "false");
    }
    document.getElementById("start-bot-game").textContent = "Play " + BOTS[botLevel].name;
  }

  function render() {
    var result = gameResult(state);
    gameOver = result.over && !puzzleActive;
    statusElement.textContent = describeStatus(state, result);
    undoButton.disabled = puzzleActive || history.length === 0 || (thinking && !computerTimer);
    document.getElementById("flip").setAttribute("aria-pressed", flipped ? "true" : "false");
    renderPlayers();
    renderBoard();
    renderMoves();
    renderPuzzle();
    renderView();
  }

  function commitMove(move, allMoves) {
    if (puzzleActive) {
      var puzzle = PUZZLES[puzzleIndex];
      var isCorrect = move.from === squareFromName(puzzle.from) &&
        move.to === squareFromName(puzzle.to) &&
        (move.promotion || null) === puzzle.promotion;
      if (!isCorrect) {
        puzzleFeedback = "That move is legal, but it does not solve this puzzle. Try again.";
        selected = null;
        selectedMoves = [];
        render();
        return;
      }
    }
    var before = state;
    var next = applyMove(before, move);
    var notation = moveNotation(before, move, allMoves, next);
    history.push({ state: before, move: move, notation: notation });
    state = next;
    lastMove = { from: move.from, to: move.to };
    if (puzzleActive) {
      puzzleSolved = true;
      puzzlesSolved += 1;
      puzzleFeedback = "";
    } else if (!computerMode) {
      flipped = state.turn === "b";
    }
    selected = null;
    selectedMoves = [];
    pendingPromotion = null;
    promotionElement.hidden = true;
    render();
    if (!puzzleActive && !gameOver && computerMode && state.turn === "b") scheduleComputerMove();
  }

  function scheduleComputerMove() {
    thinking = true;
    render();
    computerTimer = window.setTimeout(function () {
      computerTimer = null;
      var moves = legalMoves(state);
      if (moves.length && !gameOver && computerMode && state.turn === "b") {
        var move = chooseComputerMove(state);
        thinking = false;
        commitMove(move, moves);
      } else {
        thinking = false;
        render();
      }
    }, 180);
  }

  function chooseSquare(square) {
    if (gameOver || puzzleSolved || thinking || promotionElement.hidden === false) return;
    var targetMoves = [];
    for (var i = 0; i < selectedMoves.length; i += 1) {
      if (selectedMoves[i].to === square) targetMoves.push(selectedMoves[i]);
    }
    if (targetMoves.length) {
      if (targetMoves.length > 1 && targetMoves[0].promotion) {
        pendingPromotion = { moves: targetMoves, allMoves: legalMoves(state) };
        showPromotionChoices();
      } else {
        commitMove(targetMoves[0], legalMoves(state));
      }
      return;
    }
    if (selected === square) {
      selected = null;
      selectedMoves = [];
      renderBoard();
      return;
    }
    if (colorOf(state.board[square]) === state.turn &&
        !(computerMode && state.turn === "b")) {
      selected = square;
      selectedMoves = legalMoves(state, square);
    } else {
      selected = null;
      selectedMoves = [];
    }
    renderBoard();
  }

  function showPromotionChoices() {
    var buttons = promotionElement.querySelectorAll("[data-piece]");
    for (var i = 0; i < buttons.length; i += 1) {
      var type = buttons[i].getAttribute("data-piece");
      buttons[i].textContent = GLYPHS[state.turn === "w" ? type.toUpperCase() : type];
    }
    promotionElement.hidden = false;
    buttons[0].focus();
  }

  function startNewGame() {
    if (computerTimer !== null) window.clearTimeout(computerTimer);
    computerTimer = null;
    thinking = false;
    state = initialState();
    selected = null;
    selectedMoves = [];
    lastMove = null;
    history = [];
    pendingPromotion = null;
    puzzleActive = false;
    puzzleSolved = false;
    puzzleFeedback = "";
    puzzleHintShown = false;
    flipped = false;
    promotionElement.hidden = true;
    render();
  }

  function loadPuzzle() {
    if (computerTimer !== null) window.clearTimeout(computerTimer);
    computerTimer = null;
    thinking = false;
    puzzleActive = true;
    puzzleSolved = false;
    puzzleFeedback = "";
    puzzleHintShown = false;
    state = stateFromFen(PUZZLES[puzzleIndex].fen);
    selected = null;
    selectedMoves = [];
    lastMove = null;
    history = [];
    pendingPromotion = null;
    flipped = false;
    promotionElement.hidden = true;
    render();
  }

  function showView(view) {
    if (view === "puzzles") {
      activeView = "puzzles";
      loadPuzzle();
      return;
    }
    if (computerTimer !== null) {
      window.clearTimeout(computerTimer);
      computerTimer = null;
      thinking = false;
    }
    if (puzzleActive) startNewGame();
    activeView = view;
    render();
    if (view === "play" && computerMode && state.turn === "b" && !gameOver) scheduleComputerMove();
  }

  function undoMove() {
    if (computerTimer !== null) {
      window.clearTimeout(computerTimer);
      computerTimer = null;
      thinking = false;
    }
    if (!history.length) return;
    var count = computerMode && history.length > 1 && state.turn === "w" ? 2 : 1;
    while (count > 0 && history.length) {
      var entry = history.pop();
      state = entry.state;
      count -= 1;
    }
    selected = null;
    selectedMoves = [];
    lastMove = history.length ? { from: history[history.length - 1].move.from, to: history[history.length - 1].move.to } : null;
    if (!puzzleActive && !computerMode) flipped = state.turn === "b";
    promotionElement.hidden = true;
    render();
  }

  boardElement.addEventListener("click", function (event) {
    var target = event.target;
    while (target && target !== boardElement && !target.getAttribute("data-square")) target = target.parentNode;
    if (target && target !== boardElement) chooseSquare(Number(target.getAttribute("data-square")));
  });
  document.getElementById("new-game").addEventListener("click", startNewGame);
  undoButton.addEventListener("click", undoMove);
  var navigationButtons = document.querySelectorAll("[data-view]");
  for (var navIndex = 0; navIndex < navigationButtons.length; navIndex += 1) {
    navigationButtons[navIndex].addEventListener("click", function () {
      showView(this.getAttribute("data-view"));
    });
  }
  document.getElementById("bot-library").addEventListener("click", function (event) {
    var target = event.target;
    while (target && target !== this && !target.getAttribute("data-level")) target = target.parentNode;
    if (!target || target === this) return;
    botLevel = Number(target.getAttribute("data-level"));
    renderView();
  });
  document.getElementById("start-bot-game").addEventListener("click", function () {
    computerMode = true;
    computerModeButton.className = "mode-button active";
    friendModeButton.className = "mode-button";
    computerModeButton.setAttribute("aria-pressed", "true");
    friendModeButton.setAttribute("aria-pressed", "false");
    activeView = "play";
    startNewGame();
  });
  document.getElementById("show-hint").addEventListener("click", function () {
    puzzleHintShown = !puzzleHintShown;
    render();
  });
  document.getElementById("next-puzzle").addEventListener("click", function () {
    puzzleIndex = (puzzleIndex + 1) % PUZZLES.length;
    loadPuzzle();
  });
  document.getElementById("flip").addEventListener("click", function () {
    flipped = !flipped;
    this.setAttribute("aria-pressed", flipped ? "true" : "false");
    renderBoard();
  });
  computerModeButton.addEventListener("click", function () {
    if (computerMode) return;
    computerMode = true;
    computerModeButton.className = "mode-button active";
    friendModeButton.className = "mode-button";
    computerModeButton.setAttribute("aria-pressed", "true");
    friendModeButton.setAttribute("aria-pressed", "false");
    startNewGame();
  });
  friendModeButton.addEventListener("click", function () {
    if (!computerMode) return;
    computerMode = false;
    computerModeButton.className = "mode-button";
    friendModeButton.className = "mode-button active";
    computerModeButton.setAttribute("aria-pressed", "false");
    friendModeButton.setAttribute("aria-pressed", "true");
    startNewGame();
  });
  promotionElement.addEventListener("click", function (event) {
    var target = event.target;
    if (!target.getAttribute("data-piece") || !pendingPromotion) return;
    var piece = target.getAttribute("data-piece");
    for (var i = 0; i < pendingPromotion.moves.length; i += 1) {
      if (pendingPromotion.moves[i].promotion === piece) {
        commitMove(pendingPromotion.moves[i], pendingPromotion.allMoves);
        return;
      }
    }
  });

  startNewGame();
}());
