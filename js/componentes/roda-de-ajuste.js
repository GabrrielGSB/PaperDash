/* Ajustar um valor com a roda do mouse, os dois dedos no touchpad ou a pinça nele, um passo de cada vez. */

// Devolve uma função que recebe o evento da roda e responde -1, 0 ou 1. O touchpad manda dezenas de movimentos pequenos por gesto:
// eles vão se somando até valer um passo. px: quanto rolar para um passo (um clique da roda do mouse já passa disso);
// every: o intervalo mínimo entre dois passos, em ms, para um gesto forte não disparar
function wheelStepper({ px: needed = 80, every = 50 } = {}) {
  let at = -Infinity, sum = 0, stepped = -Infinity;
  return (e) => {
    const delta = e.deltaY || e.deltaX, now = performance.now();
    // A pinça no touchpad chega como roda com Ctrl, em números bem menores que os da rolagem
    const px = (e.deltaMode === 1 ? delta * 33 : e.deltaMode === 2 ? delta * 100 : delta) * (e.ctrlKey && Math.abs(delta) < 50 ? 3 : 1);
    sum = (now - at < 300 && sum * px >= 0 ? sum : 0) + px; // parar ou inverter recomeça a conta
    at = now;
    if (Math.abs(sum) < needed || now - stepped < every) {
      sum = Math.sign(sum) * Math.min(Math.abs(sum), needed);
      return 0;
    }
    const step = -Math.sign(sum);
    sum = 0;
    stepped = now;
    return step;
  };
}

// Espessura das canetas (Lousa e PDF): mais lenta, porque cada passo já se vê no traço
const penWidthStep = wheelStepper({ every: 100 });
