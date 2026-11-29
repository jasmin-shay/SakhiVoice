// Draws the payment receipt as a picture (like a screenshot), so it can be sent on WhatsApp.
// Made on the phone; never uploaded anywhere.
export function makeReceiptImage({ title, toLabel, amountLabel, timeLabel, name, amount, time, upi }) {
  return new Promise((resolve) => {
    const W = 720;
    const H = 900;
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const g = c.getContext("2d");
    const font = (size, weight = 600) =>
      `${weight} ${size}px system-ui, "Noto Sans", "Noto Sans Malayalam", "Noto Sans Tamil", sans-serif`;

    // background
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#eaf6f4");
    bg.addColorStop(1, "#fdf8f1");
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);

    // card
    g.fillStyle = "#ffffff";
    g.beginPath();
    g.roundRect(50, 140, W - 100, 620, 32);
    g.fill();

    // tick
    g.fillStyle = "#16a34a";
    g.beginPath();
    g.arc(W / 2, 140, 64, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "#fff";
    g.lineWidth = 14;
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(W / 2 - 26, 142);
    g.lineTo(W / 2 - 6, 162);
    g.lineTo(W / 2 + 30, 120);
    g.stroke();

    g.textAlign = "center";
    g.fillStyle = "#16a34a";
    g.font = font(40, 700);
    g.fillText(title, W / 2, 270);

    g.fillStyle = "#0f766e";
    g.font = font(86, 800);
    g.fillText("₹" + amount, W / 2, 390);

    const row = (y, label, value) => {
      g.textAlign = "left";
      g.fillStyle = "#64748b";
      g.font = font(28, 500);
      g.fillText(label, 100, y);
      g.textAlign = "right";
      g.fillStyle = "#1f2a37";
      g.font = font(30, 700);
      g.fillText(value, W - 100, y);
      g.fillStyle = "#e2e8f0";
      g.fillRect(100, y + 24, W - 200, 2);
    };
    row(490, toLabel, name);
    if (upi) row(570, "UPI", upi);
    row(upi ? 650 : 570, timeLabel, time);

    g.textAlign = "center";
    g.fillStyle = "#64748b";
    g.font = font(26, 500);
    g.fillText("Sent with Sakhi Voice", W / 2, 840);

    c.toBlob((b) => resolve(b), "image/png");
  });
}
