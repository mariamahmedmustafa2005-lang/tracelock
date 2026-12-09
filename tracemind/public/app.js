// The page talks to the service in three places:
//   on load      GET /api/health  and  GET /api/cases
//   on send      POST /api/chat
// Nothing else happens in the browser: no answer is written here.

const chat = document.getElementById('chat');
const form = document.getElementById('composer');
const input = document.getElementById('input');
const send = document.getElementById('send');
const picker = document.getElementById('casePicker');
const provider = document.getElementById('provider');
const suggestions = document.getElementById('suggestions');

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function addMessage(role, text) {
  const article = el('article', 'msg ' + role);
  article.appendChild(el('div', 'who', role === 'user' ? 'You' : 'TraceMind'));
  const paragraph = el('p');
  paragraph.textContent = text;
  article.appendChild(paragraph);
  chat.appendChild(article);
  article.scrollIntoView({ behavior: 'smooth', block: 'end' });
  return article;
}

function addSources(article, response) {
  const sources = response.sources || [];
  if (!sources.length) {
    article.appendChild(el('div', 'meta', 'No rows were read for this answer.'));
    return;
  }
  const box = el('div', 'sources');
  box.appendChild(el('span', 'label', 'Read from'));
  const seen = new Set();
  for (const source of sources) {
    const shown = source.reference || source.label;
    const key = source.table + ':' + shown;
    if (seen.has(key)) continue;
    seen.add(key);
    box.appendChild(el('span', 'chip', source.table + ' · ' + shown));
  }
  article.appendChild(box);

  const meta = el('div', 'meta');
  const rows = response.meta?.rows_read || {};
  const counts = Object.entries(rows).map(([k, v]) => v + ' ' + k.replace('_', ' ')).join(', ');
  const parts = [response.meta?.provider === 'gemini' ? 'Gemini ' + response.meta.model : 'offline answer'];
  if (counts) parts.push(counts + ' read');
  parts.push(response.meta?.latency_ms + ' ms');
  meta.textContent = parts.join(' · ');
  if (response.meta?.note) {
    meta.appendChild(document.createElement('br'));
    meta.appendChild(el('span', 'warn', response.meta.note));
  }
  article.appendChild(meta);
}

async function ask(question) {
  if (!question.trim()) return;
  suggestions?.remove();
  addMessage('user', question);
  input.value = '';
  send.disabled = true;

  const waiting = el('article', 'msg assistant');
  waiting.appendChild(el('div', 'who', 'TraceMind'));
  waiting.appendChild(el('p', 'thinking', 'Reading the case file…'));
  chat.appendChild(waiting);
  waiting.scrollIntoView({ behavior: 'smooth', block: 'end' });

  try {
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, case: picker.value || null }),
    });
    const data = await response.json();
    waiting.remove();
    if (!response.ok) {
      const article = addMessage('assistant', data.error || 'Something went wrong.');
      if (data.hint) article.appendChild(el('p', 'problem-hint', data.hint));
      return;
    }
    const article = addMessage('assistant', data.answer);
    addSources(article, data);
  } catch (error) {
    waiting.remove();
    addMessage('assistant', 'The service did not answer: ' + error.message);
  } finally {
    send.disabled = false;
    input.focus();
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  ask(input.value);
});

input.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    ask(input.value);
  }
});

suggestions?.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (button) ask(button.dataset.q);
});

(async function start() {
  try {
    const health = await (await fetch('/api/health')).json();
    if (health.database === 'empty') {
      provider.textContent = 'Database empty · run npm run db:load';
    } else if (health.database === 'no-tables') {
      provider.textContent = 'Tables missing · run npm run db:load';
    } else if (health.database !== 'up') {
      provider.textContent = 'Database not reachable';
    } else if (health.provider === 'gemini') {
      provider.textContent = 'Gemini · ' + health.model;
    } else {
      provider.textContent = 'Offline mode · no API key';
    }
    // Say what is wrong once, at the top, instead of waiting for a question.
    if (health.problem) {
      const article = addMessage('assistant', health.problem.error);
      if (health.problem.hint) article.appendChild(el('p', 'problem-hint', health.problem.hint));
    }
  } catch {
    provider.textContent = 'Service not reachable';
  }

  try {
    const { cases } = await (await fetch('/api/cases')).json();
    for (const item of cases || []) {
      const option = document.createElement('option');
      option.value = item.reference;
      option.textContent = item.reference + ' · ' + item.title.slice(0, 34);
      picker.appendChild(option);
    }
  } catch {
    /* the dropdown is a convenience; the page still works without it */
  }
})();
