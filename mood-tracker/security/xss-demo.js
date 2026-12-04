// Практична №15: порівняння небезпечного й безпечного способів виводу тексту користувача.
const payloadInput = document.querySelector('#payload');

// Екранування спеціальних символів HTML: рядок лишається текстом, а не розміткою.
function escapeHtml(str) {
    const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return String(str).replace(/[&<>"']/g, (ch) => map[ch]);
}

// ДО (НЕБЕЗПЕЧНО): значення підставляється в розмітку як є.
document.querySelector('#run-unsafe').addEventListener('click', () => {
    const out = document.querySelector('#out-unsafe');
    out.innerHTML = `<article class="card"><p>${payloadInput.value}</p></article>`;
});

// ПІСЛЯ 1: елемент створюється кодом, значення записується через textContent.
document.querySelector('#run-text').addEventListener('click', () => {
    const out = document.querySelector('#out-text');
    const card = document.createElement('article');
    card.classList.add('card');
    const note = document.createElement('p');
    note.textContent = payloadInput.value;
    card.append(note);
    out.replaceChildren(card);
});

// ПІСЛЯ 2: розмітку-обгортку пишемо рядком, а дані пропускаємо через escapeHtml.
document.querySelector('#run-escape').addEventListener('click', () => {
    const out = document.querySelector('#out-escape');
    out.innerHTML = `<article class="card"><p>${escapeHtml(payloadInput.value)}</p></article>`;
});
