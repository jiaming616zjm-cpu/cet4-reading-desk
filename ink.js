const colors = ['#176e55', '#bb3440', '#305ec4', '#b78312'];
export { colors };

export function attachInk(canvas, key, record, settings, onChange) {
  const ctx = canvas.getContext('2d');
  let active;
  let cursor;
  let scrolling;
  let removed = false;
  const original = record.ink[key] ?? [];
  let strokes = original;

  function repaint() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const stroke of strokes) paint(stroke);
    if (active) paint(active);
  }

  function paint(stroke) {
    const points = stroke.points;
    const base = canvas.width * (stroke.mode === 'highlight' ? 0.021 : 0.0037);
    ctx.strokeStyle = stroke.color;
    ctx.fillStyle = stroke.color;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.globalAlpha = stroke.mode === 'highlight' ? 0.30 : 1;
    if (points.length === 1) {
      const [x, y, pressure] = points[0];
      ctx.beginPath();
      ctx.arc(x * canvas.width, y * canvas.height, base * (0.42 + pressure * 0.2), 0, Math.PI * 2);
      ctx.fill();
    } else if (stroke.mode === 'highlight') {
      ctx.lineWidth = base;
      ctx.beginPath();
      ctx.moveTo(points[0][0] * canvas.width, points[0][1] * canvas.height);
      for (const [x, y] of points.slice(1)) ctx.lineTo(x * canvas.width, y * canvas.height);
      ctx.stroke();
    } else {
      for (let i = 1; i < points.length; i++) {
        const [x0, y0, p0] = points[i - 1];
        const [x1, y1, p1] = points[i];
        ctx.lineWidth = base * (0.55 + (p0 + p1) * 0.47);
        ctx.beginPath();
        ctx.moveTo(x0 * canvas.width, y0 * canvas.height);
        ctx.lineTo(x1 * canvas.width, y1 * canvas.height);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  function point(event, rect) {
    const clamp = n => Math.max(0, Math.min(1, n));
    return [clamp((event.clientX - rect.left) / rect.width),
      clamp((event.clientY - rect.top) / rect.height), event.pressure || 0.5];
  }

  function erase([x, y], rect) {
    const maxDistance = 17;
    const next = strokes.filter(stroke => !stroke.points.some((p, index) => {
      const prev = stroke.points[Math.max(0, index - 1)];
      const ax = (prev[0] - x) * rect.width;
      const ay = (prev[1] - y) * rect.height;
      const dx = (p[0] - prev[0]) * rect.width;
      const dy = (p[1] - prev[1]) * rect.height;
      const length = dx * dx + dy * dy;
      const t = length ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / length)) : 0;
      return Math.hypot(ax + t * dx, ay + t * dy) <= maxDistance;
    }));
    removed ||= next.length !== strokes.length;
    strokes = next;
  }

  function down(event) {
    if (settings.mode === 'read' || event.button > 0) return;
    if (event.pointerType === 'touch' && !settings.finger) {
      if (cursor === undefined && !scrolling && event.isPrimary) {
        event.preventDefault();
        scrolling = { pointerId: event.pointerId, startY: event.clientY, container: canvas.closest('.reader-scroll') };
        scrolling.startTop = scrolling.container.scrollTop;
        canvas.setPointerCapture(event.pointerId);
      }
      return;
    }
    if (cursor !== undefined) return;
    event.preventDefault();
    cursor = event.pointerId;
    removed = false;
    canvas.setPointerCapture(cursor);
    const rect = canvas.getBoundingClientRect();
    if (settings.mode === 'erase') erase(point(event, rect), rect);
    else active = { mode: settings.mode, color: settings.color, points: [point(event, rect)] };
    repaint();
  }

  function move(event) {
    if (scrolling?.pointerId === event.pointerId) {
      if (cursor === undefined) scrolling.container.scrollTop = scrolling.startTop + scrolling.startY - event.clientY;
      return;
    }
    if (cursor !== event.pointerId) return;
    event.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const samples = event.getCoalescedEvents?.();
    for (const sample of samples?.length ? samples : [event]) {
      const next = point(sample, rect);
      if (active) active.points.push(next);
      else erase(next, rect);
    }
    repaint();
  }

  function finish(event) {
    if (scrolling?.pointerId === event.pointerId) scrolling = undefined;
    if (cursor !== event.pointerId) return;
    if (active || removed) {
      const before = record.ink[key] ?? [];
      if (active) strokes = [...strokes, active];
      record.ink[key] = strokes;
      onChange(before);
    }
    active = undefined;
    cursor = undefined;
    removed = false;
    repaint();
  }

  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', finish);
  canvas.addEventListener('pointercancel', finish);
  canvas.addEventListener('lostpointercapture', finish);
  repaint();
  return { repaint() {
    if (cursor === undefined) strokes = record.ink[key] ?? [];
    repaint();
  } };
}
