// @maintained-by-ai 2026-12-16
// charDragGhost — the shared HTML5 drag ghost for character chips (the 40×40
// disc + initial SVG). Lives in its own file because react-refresh only
// permits COMPONENT exports to ride alongside a component file — and because
// two boards now share the ghost law: the indoor ItemsPanel and the
// settlement SettlementTokenPanel both import it.
export const createCharDragGhost = (e, charName) => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', '40');
    svg.setAttribute('height', '40');
    svg.setAttribute('viewBox', '0 0 40 40');

    const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    circle.setAttribute('cx', '20');
    circle.setAttribute('cy', '20');
    circle.setAttribute('r', '18');
    circle.setAttribute('fill', '#4a90d9');
    circle.setAttribute('stroke', '#2c5f8a');
    circle.setAttribute('stroke-width', '2');
    svg.appendChild(circle);

    const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    text.setAttribute('x', '20');
    text.setAttribute('y', '25');
    text.setAttribute('textAnchor', 'middle');
    text.setAttribute('fill', '#fff');
    text.setAttribute('font-size', '18');
    text.setAttribute('font-weight', 'bold');
    text.textContent = charName.charAt(0).toUpperCase();
    svg.appendChild(text);

    const ghost = document.createElement('div');
    ghost.style.position = 'absolute';
    ghost.style.top = '-9999px';
    ghost.style.left = '-9999px';
    ghost.appendChild(svg);
    document.body.appendChild(ghost);
    e.dataTransfer.setDragImage(ghost, 20, 20);
    setTimeout(() => document.body.removeChild(ghost), 0);
};
