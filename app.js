document.addEventListener('DOMContentLoaded', () => {
  const canvas = document.getElementById('cube-canvas');
  if (!canvas) return;

  const ctx = canvas.getContext('2d');
  let width = (canvas.width = window.innerWidth);
  let height = (canvas.height = window.innerHeight);

  window.addEventListener('resize', () => {
    width = canvas.width = window.innerWidth;
    height = canvas.height = window.innerHeight;
  });

  // 3D Cube vertices and edges for smooth ASMR wireframe + soft glass cubes
  const vertices = [
    [-1, -1, -1],
    [1, -1, -1],
    [1, 1, -1],
    [-1, 1, -1],
    [-1, -1, 1],
    [1, -1, 1],
    [1, 1, 1],
    [-1, 1, 1]
  ];

  const edges = [
    [0, 1], [1, 2], [2, 3], [3, 0],
    [4, 5], [5, 6], [6, 7], [7, 4],
    [0, 4], [1, 5], [2, 6], [3, 7]
  ];

  const faces = [
    [0, 1, 2, 3],
    [4, 5, 6, 7],
    [0, 1, 5, 4],
    [2, 3, 7, 6],
    [0, 3, 7, 4],
    [1, 2, 6, 5]
  ];

  class FloatingCube {
    constructor() {
      this.reset(true);
    }

    reset(initial = false) {
      this.size = Math.random() * 26 + 14;
      this.x = Math.random() * width;
      this.y = initial ? Math.random() * height : height + this.size * 2;
      this.speedY = -(Math.random() * 0.35 + 0.15);
      this.driftX = (Math.random() - 0.5) * 0.25;
      this.angleX = Math.random() * Math.PI * 2;
      this.angleY = Math.random() * Math.PI * 2;
      this.angleZ = Math.random() * Math.PI * 2;
      this.rotSpeedX = (Math.random() - 0.5) * 0.008;
      this.rotSpeedY = (Math.random() - 0.5) * 0.008;
      this.rotSpeedZ = (Math.random() - 0.5) * 0.006;
      this.alpha = Math.random() * 0.25 + 0.08;
    }

    update() {
      this.y += this.speedY;
      this.x += this.driftX;
      this.angleX += this.rotSpeedX;
      this.angleY += this.rotSpeedY;
      this.angleZ += this.rotSpeedZ;

      if (this.y < -this.size * 3) {
        this.reset(false);
      }
    }

    project(v) {
      let [x, y, z] = v;

      // Rotate X
      let cosX = Math.cos(this.angleX);
      let sinX = Math.sin(this.angleX);
      let y1 = y * cosX - z * sinX;
      let z1 = y * sinX + z * cosX;
      y = y1;
      z = z1;

      // Rotate Y
      let cosY = Math.cos(this.angleY);
      let sinY = Math.sin(this.angleY);
      let x2 = x * cosY + z * sinY;
      let z2 = -x * sinY + z * cosY;
      x = x2;
      z = z2;

      // Rotate Z
      let cosZ = Math.cos(this.angleZ);
      let sinZ = Math.sin(this.angleZ);
      let x3 = x * cosZ - y * sinZ;
      let y3 = x * sinZ + y * cosZ;
      x = x3;
      y = y3;

      const fov = 300;
      const scale = fov / (fov + z * this.size + 120);
      return [
        this.x + x * this.size * scale,
        this.y + y * this.size * scale
      ];
    }

    draw() {
      const projected = vertices.map(v => this.project(v));

      // Subtle translucent faces
      ctx.fillStyle = `rgba(59, 130, 246, ${this.alpha * 0.28})`;
      for (const face of faces) {
        ctx.beginPath();
        ctx.moveTo(projected[face[0]][0], projected[face[0]][1]);
        for (let i = 1; i < face.length; i++) {
          ctx.lineTo(projected[face[i]][0], projected[face[i]][1]);
        }
        ctx.closePath();
        ctx.fill();
      }

      // Clean glowing edges
      ctx.strokeStyle = `rgba(147, 197, 253, ${this.alpha})`;
      ctx.lineWidth = 1;
      for (const [start, end] of edges) {
        ctx.beginPath();
        ctx.moveTo(projected[start][0], projected[start][1]);
        ctx.lineTo(projected[end][0], projected[end][1]);
        ctx.stroke();
      }
    }
  }

  const cubes = Array.from({ length: 24 }, () => new FloatingCube());

  function animate() {
    ctx.clearRect(0, 0, width, height);
    for (const cube of cubes) {
      cube.update();
      cube.draw();
    }
    requestAnimationFrame(animate);
  }

  animate();
});