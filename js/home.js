import {
    BOOKS,
    HOMEPAGE_SECTION_ORDER,
    assetUrl,
    bookUrl,
    escapeHtml,
    extractAnnotations,
    loadBookNotes,
    parseSections
} from "./library.js";

const shelf = document.querySelector("#book-shelf");
const status = document.querySelector("#notes-status");
const noteSections = document.querySelector("#note-sections");
const shuffleButton = document.querySelector("#shuffle-button");
const shelfControls = document.querySelectorAll("[data-shelf-direction]");
const HOMEPAGE_SAMPLE_SIZE = 4;
let notePool = {};
let activeShelfIndex = 0;

/* Render every cover as a real link before the slower Markdown requests begin. */
function renderShelf() {
    shelf.innerHTML = BOOKS.map((book) => [
        '<a class="shelf-book" href="', bookUrl(book), '" aria-label="Abrir ', escapeHtml(book.title), '">',
        '<span class="shelf-book__cover">',
        '<img src="', assetUrl(book.image), '" alt="Portada de ', escapeHtml(book.title), '">',
        "</span>",
        '<span class="shelf-book__title">', escapeHtml(book.title), "</span>",
        "</a>"
    ].join("")).join("");

    /* Reset the carousel to the first cover whenever the shelf is rebuilt. */
    activeShelfIndex = 0;
    shelf.scrollLeft = 0;
}

/* Fisher–Yates creates an unbiased copy, leaving the reusable source pool intact. */
function shuffled(items) {
    const copy = [...items];

    for (let index = copy.length - 1; index > 0; index -= 1) {
        const randomIndex = Math.floor(Math.random() * (index + 1));
        [copy[index], copy[randomIndex]] = [copy[randomIndex], copy[index]];
    }

    return copy;
}

/*
 * Each category independently selects four cards. The Fisher–Yates shuffle runs
 * again on every load and every button press, so the chosen notes change while
 * Math.min gracefully handles categories with fewer than four available notes.
 */
function randomSample(items) {
    return shuffled(items).slice(0, Math.min(HOMEPAGE_SAMPLE_SIZE, items.length));
}

/* Keep long notebook passages readable on the homepage while preserving the source. */
function shortened(text, maximumLength = 310) {
    if (text.length <= maximumLength) {
        return text;
    }

    const clipped = text.slice(0, maximumLength);
    const lastSpace = clipped.lastIndexOf(" ");
    return clipped.slice(0, lastSpace > 200 ? lastSpace : maximumLength).trim() + "…";
}

/* Build one paper-like card with its source cover, title and full-book destination. */
function noteCard(annotation, sectionName) {
    const quoteMarks = sectionName === "Citas" ? '<span class="quote-mark" aria-hidden="true">“</span>' : "";
    /* Quotes remain complete; only longer reflection previews are shortened. */
    const displayText = sectionName === "Citas" ? annotation.text : shortened(annotation.text);

    return [
        '<article class="note-card note-card--', sectionName.toLowerCase(), '">',
        '<a class="note-card__cover" href="', bookUrl(annotation.book), '" tabindex="-1" aria-hidden="true">',
        '<img src="', assetUrl(annotation.book.image), '" alt="">',
        "</a>",
        '<div class="note-card__body">',
        quoteMarks,
        "<p>", escapeHtml(displayText), "</p>",
        '<a class="note-card__source" href="', bookUrl(annotation.book), '">',
        escapeHtml(annotation.book.title), ' <span aria-hidden="true">›</span>',
        "</a>",
        "</div>",
        "</article>"
    ].join("");
}

/* Draw only quotes and reflections in the homepage's streamlined reading feed. */
function renderRandomNotes() {
    noteSections.innerHTML = HOMEPAGE_SECTION_ORDER.map((sectionName) => {
        const sample = randomSample(notePool[sectionName] || []);
        const cards = sample.length
            ? sample.map((annotation) => noteCard(annotation, sectionName)).join("")
            : '<p class="empty-section">Todavía no hay apuntes en esta sección.</p>';

        return [
            '<section class="note-group" aria-labelledby="', sectionName.toLowerCase(), '-title">',
            '<div class="note-group__heading">',
            '<span class="note-group__rule" aria-hidden="true"></span>',
            '<h3 id="', sectionName.toLowerCase(), '-title">', sectionName, "</h3>",
            '<span class="note-group__rule" aria-hidden="true"></span>',
            "</div>",
            '<div class="note-grid">', cards, "</div>",
            "</section>"
        ].join("");
    }).join("");

    status.hidden = true;
    noteSections.hidden = false;
}

/*
 * Advance the saved active-cover index one place. Modulo arithmetic wraps the
 * carousel at both ends, so visitors can continually rotate in either direction.
 * Explicit scroll coordinates are used instead of scrollIntoView() because the
 * shelf is a nested horizontal scroll container inside the wooden bookcase.
 */
function moveShelf(direction) {
    const books = [...shelf.querySelectorAll(".shelf-book")];

    if (!books.length) {
        return;
    }

    activeShelfIndex = (activeShelfIndex + direction + books.length) % books.length;
    const targetBook = books[activeShelfIndex];
    /* Align to the first cover's left edge so even nearby visible covers advance. */
    const leadingPosition = targetBook.offsetLeft - books[0].offsetLeft;
    const maximumPosition = shelf.scrollWidth - shelf.clientWidth;
    const targetPosition = Math.max(0, Math.min(leadingPosition, maximumPosition));

    /*
     * Directly assigning scrollLeft works in Firefox, Chromium and WebKit.
     * The CSS scroll-behavior rule still supplies the smooth movement where
     * visitors have not requested reduced motion, without relying on an
     * options-object implementation of Element.scrollTo().
     */
    shelf.scrollLeft = targetPosition;
}

/* Fetch all notebooks in parallel, then label every extracted note with its book. */
async function prepareNotes() {
    try {
        const loadedBooks = await Promise.all(BOOKS.map(async (book) => ({
            book,
            sections: parseSections(await loadBookNotes(book))
        })));

        /* Build a pool only for homepage sections; Contenido remains on book pages. */
        notePool = Object.fromEntries(HOMEPAGE_SECTION_ORDER.map((sectionName) => {
            const annotations = loadedBooks.flatMap(({ book, sections }) =>
                extractAnnotations(sectionName, sections[sectionName] || "")
                    .map((text) => ({ text, book }))
            );
            return [sectionName, annotations];
        }));

        renderRandomNotes();
    } catch (error) {
        status.classList.add("loading-note--error");
        status.textContent = "No pude abrir las notas. Sirve esta carpeta con un servidor local para permitir la lectura de los archivos Markdown.";
        shuffleButton.disabled = true;
        console.error(error);
    }
}

/* The button repeats the same random selection without re-fetching any file. */
shuffleButton.addEventListener("click", () => {
    renderRandomNotes();
    shuffleButton.classList.remove("is-shuffling");
    window.requestAnimationFrame(() => shuffleButton.classList.add("is-shuffling"));
});

/* Each shelf arrow requests one previous or next cover after the shelf is rendered. */
shelfControls.forEach((control) => {
    control.addEventListener("click", () => moveShelf(Number(control.dataset.shelfDirection)));
});

renderShelf();
prepareNotes();
