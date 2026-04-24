const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
function resize() { canvas.width = window.innerWidth; canvas.height = window.innerHeight; }
window.addEventListener('resize', resize); resize();

// 1. DATA & SETTINGS
const MAP_W = 1800, STORE_H = 1000, PARK_H = 400, MAP_H = STORE_H + PARK_H; 
let money = 20, gems = 0, vipUnlocked = false, isMonitorOpen = false;
let gameTime = 0, dayCount = 1; const TIME_SPEED = 2; 
let minerUnlocked = false, btc = 0, btcRate = 0.00005, btcTimer = 0, pcLevel = 1, pcUpgCost = 500;
let floatTexts = [], checkoutQueue = [], solidObjects = [];
const ITEM_PRICES = { 'wheat': 5, 'tomato': 8, 'milk': 12, 'coffee': 25 };
let isDarkMode = false, isOSDark = false, internetLevel = 0, isAppLoading = false;
const loadingTimes = [3000, 2000, 1000]; 

let fbPlaying = false, birdY = 150, birdV = 0, fbPipes = [], fbScore = 0, fbHighScore = 0, fbFrames = 0;
let stats = { totalMoneyEarned: 20, wheatSold: 0, tomatoSold: 0, milkSold: 0, coffeeSold: 0, customersServed: 0 };
let quests = [
    { id: 1, title: 'Petani Pemula', desc: 'Jual 30 Gandum', target: 30, type: 'wheatSold', reward: 30, claimed: false },
    { id: 2, title: 'Juragan Tomat', desc: 'Jual 20 Tomat', target: 20, type: 'tomatoSold', reward: 40, claimed: false },
    { id: 3, title: 'Layanan Prima', desc: 'Layanin 25 Pelanggan', target: 25, type: 'customersServed', reward: 50, claimed: false }
];

let terminalMessages = ["[MINER] Block hash found: 0x8f9a2b...", "[SYS] Ping to pool: 45ms", "[GPU-1] Temp: 65C", "[MINER] Accepted share", "[NET] Job received"];
let termInterval;

// AUDIO BGM
const bgmDay = new Audio('https://actions.google.com/sounds/v1/ambiences/barn_swallows.ogg');
const bgmNight = new Audio('https://actions.google.com/sounds/v1/ambiences/night_crickets.ogg');
bgmDay.loop = true; bgmDay.volume = 0.4;
bgmNight.loop = true; bgmNight.volume = 0.5;
let audioStarted = false;
let isMuted = false;

function initAudio() { if (audioStarted || isMuted) return; audioStarted = true; updateBGM(); }
window.addEventListener('pointerdown', initAudio);

function updateBGM() {
    if (!audioStarted || isMuted) return;
    let tp = (gameTime % 24000) / 24000;
    if (tp > 0.5) { if (!bgmDay.paused) bgmDay.pause(); if (bgmNight.paused) bgmNight.play(); } 
    else { if (!bgmNight.paused) bgmNight.pause(); if (bgmDay.paused) bgmDay.play(); }
}

function toggleMute() {
    isMuted = !isMuted; bgmDay.muted = isMuted; bgmNight.muted = isMuted;
    document.getElementById('btn-mute').innerText = isMuted ? "🔊 NYALAKAN SUARA" : "🔈 MATIKAN SUARA";
}

// 2. CORE FUNCTIONS
function openSettings() {
    document.getElementById('settings-modal').classList.remove('hidden');
    document.getElementById('stat-money').innerText = Math.floor(stats.totalMoneyEarned);
    document.getElementById('stat-wheat').innerText = stats.wheatSold;
    document.getElementById('stat-tomato').innerText = stats.tomatoSold;
    document.getElementById('stat-milk').innerText = stats.milkSold;
    document.getElementById('stat-coffee').innerText = stats.coffeeSold;
    document.getElementById('stat-cust').innerText = stats.customersServed;
}
function closeSettings() { document.getElementById('settings-modal').classList.add('hidden'); }
function toggleDarkMode() {
    isDarkMode = !isDarkMode;
    document.getElementById('hud-left').classList.toggle('dark-hud');
    document.getElementById('hud-right').classList.toggle('dark-hud');
}
function toggleOSDarkMode() {
    isOSDark = !isOSDark;
    document.getElementById('monitor-ui').classList.toggle('os-dark');
}

// 3. GAME CLASSES (Simplified Waypoints Logic)
class Player {
    constructor() { this.x = MAP_W / 2; this.y = STORE_H / 2 + 100; this.speed = 4.0; this.radius = 12; this.inv = { wheat: 0, tomato: 0, milk: 0, coffee: 0 }; this.maxInv = 5; this.angle = 0; this.wobble = 0; }
    get totalInv() { return this.inv.wheat + this.inv.tomato + this.inv.milk + this.inv.coffee; }
    update() {
        let dir = getDirection();
        if (dir.dx !== 0 || dir.dy !== 0) { 
            tryMove(this, dir.dx * this.speed, dir.dy * this.speed, this.radius); 
            this.angle = Math.atan2(dir.dy, dir.dx) + Math.PI / 2; this.wobble += 0.35; 
        } else this.wobble = 0;
        this.x = Math.max(this.radius, Math.min(MAP_W - this.radius, this.x)); 
        this.y = Math.max(this.radius, Math.min(MAP_H - this.radius, this.y)); 
    }
    draw() { drawCharacter(ctx, this.x, this.y, this.angle, '#f1c27d', '#3498db', this.wobble, { backpack: this.maxInv > 5, shoes: this.speed > 4.0 }); }
}

class Farm {
    constructor(x, y, type, price, label, reqIdx) { this.x = x; this.y = y; this.type = type; this.label = label; this.reqIdx = reqIdx; this.price = price; this.unlocked = false; this.grown = 0; this.timer = 0; this.maxGrown = 5; this.buyTimer = 0; this.upgPrice = Math.floor(price * 1.5) + 30; }
    checkVisibility() { return this.reqIdx === -1 || farms[this.reqIdx].unlocked; }
    update() {
        if (!this.checkVisibility()) return; 
        if (!this.unlocked) { 
            if (Math.hypot(player.x - this.x, player.y - this.y) < 70 && money >= this.price) {
                this.buyTimer++; if (this.buyTimer >= 120) { money -= this.price; this.unlocked = true; this.buyTimer = 0; }
            } else this.buyTimer = 0;
        } else {
            if (this.grown < this.maxGrown) { this.timer++; if (this.timer > (this.type === 'coffee' ? 250 : 150)) { this.grown++; this.timer = 0; } }
            if (Math.hypot(player.x - this.x, player.y - this.y) < 85 && this.grown > 0 && player.totalInv < player.maxInv) { this.grown--; player.inv[this.type]++; }
        }
    }
    draw() {
        if (!this.checkVisibility()) return;
        if (!this.unlocked) {
            ctx.fillStyle = 'rgba(46, 204, 113, 0.4)'; ctx.beginPath(); ctx.roundRect(this.x - 60, this.y - 60, 120, 120, 15); ctx.fill(); ctx.stroke();
            ctx.fillStyle = 'white'; ctx.textAlign = 'center'; ctx.font = "bold 14px Arial"; ctx.fillText(this.label, this.x, this.y - 10); ctx.fillText(`$${this.price}`, this.x, this.y + 15);
            if (this.buyTimer > 0) { ctx.fillStyle = '#2ecc71'; ctx.fillRect(this.x - 30, this.y - 35, 60 * (this.buyTimer / 120), 8); }
        } else {
            ctx.fillStyle = this.type === 'wheat' ? '#8d6e63' : this.type === 'tomato' ? '#4e342e' : '#7cb342';
            ctx.beginPath(); ctx.roundRect(this.x - 60, this.y - 60, 120, 120, 10); ctx.fill();
        }
    }
}

// 4. MAIN LOOP
const player = new Player();
const farms = [ new Farm(250, 350, 'wheat', 20, 'GANDUM', -1), new Farm(550, 350, 'tomato', 200, 'TOMAT', 0), new Farm(250, 650, 'milk', 450, 'SAPI', 1), new Farm(550, 650, 'coffee', 1000, 'KOPI', 2) ];
const shelves = []; // Populated similar to JS V56
const register = { x: 900, y: 300, mp: 0, update: function() { if (this.mp > 0 && Math.hypot(player.x - (this.x + 90), player.y - this.y) < 60) { money += this.mp; this.mp = 0; } }, draw: function() { ctx.fillStyle = '#8e44ad'; ctx.fillRect(this.x - 80, this.y - 40, 160, 40); } };
const monitorObj = { x: 1100, y: 300, update: function() { if (!isMonitorOpen && Math.hypot(player.x - this.x, player.y - this.y) < 40) openMonitor(); }, draw: function() { ctx.fillStyle = '#7f8c8d'; ctx.fillRect(this.x - 40, this.y - 20, 80, 40); } };
let customers = [];

function gameLoop() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    gameTime += TIME_SPEED; if (gameTime > 24000) { gameTime = 0; dayCount++; document.getElementById('hud-day').innerText = dayCount; }
    updateBGM();
    
    if (!isMonitorOpen) {
        player.update(); farms.forEach(f => f.update()); register.update(); monitorObj.update();
        // Car spawn logic similar to V56
    }
    
    ctx.save(); ctx.translate(canvas.width/2 - player.x, canvas.height/2 - player.y);
    // Draw Floor
    ctx.fillStyle = '#ecf0f1'; ctx.fillRect(0,0,MAP_W,STORE_H);
    farms.forEach(f => f.draw()); player.draw(); register.draw(); monitorObj.draw();
    
    // Draw Tutorial Arrow
    if (!farms[0].unlocked) {
        let angle = Math.atan2(farms[0].y - player.y, farms[0].x - player.x);
        ctx.save(); ctx.translate(player.x + Math.cos(angle)*60, player.y + Math.sin(angle)*60); ctx.rotate(angle);
        ctx.fillStyle = 'yellow'; ctx.beginPath(); ctx.moveTo(15,0); ctx.lineTo(-10,10); ctx.lineTo(-10,-10); ctx.fill(); ctx.restore();
    }
    ctx.restore();
    
    // Update HUD
    document.getElementById('money').innerText = Math.floor(money);
    requestAnimationFrame(gameLoop);
}

// 5. HELPER RENDERERS
function drawCharacter(ctx, x, y, angle, head, body, wobble, equip) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
    ctx.fillStyle = body; ctx.fillRect(-20, -10, 40, 20);
    ctx.fillStyle = head; ctx.beginPath(); ctx.arc(0, 0, 15, 0, Math.PI*2); ctx.fill();
    ctx.restore();
}
function getDirection() {
    let dx = 0, dy = 0;
    if (keys.w) dy--; if (keys.s) dy++; if (keys.a) dx--; if (keys.d) dx++;
    return { dx, dy };
}
function tryMove(o, dx, dy, r) { o.x += dx; o.y += dy; }
function openMonitor() { isMonitorOpen = true; document.getElementById('monitor-ui').classList.remove('hidden'); }
function closeMonitor() { isMonitorOpen = false; document.getElementById('monitor-ui').classList.add('hidden'); }
function openApp(id, title) { document.getElementById('app-window').classList.remove('hidden'); document.getElementById('window-title').innerText = title; }
function closeApp() { document.getElementById('app-window').classList.add('hidden'); }
function buyMiner() { if (money >= 100) { money -= 100; minerUnlocked = true; document.getElementById('crypto-locked').classList.add('hidden'); document.getElementById('crypto-unlocked').classList.remove('hidden'); } }
function buyVipCustomer() { if(gems>=100){gems-=100; vipUnlocked=true;}}
function sellBtc() { money += btc*10000; btc = 0; }
function upgradePc() { if(money>=pcUpgCost){money-=pcUpgCost; pcLevel++; pcUpgCost*=2;}}
function buyInternet(l, p) { if(money>=p){money-=p; internetLevel=l;}}
function setWallpaper(c) { document.getElementById('desktop-screen').className = c; }
function startFlappy() { fbPlaying=true; flappyLoop(); }
function flappyLoop() { if(!fbPlaying) return; requestAnimationFrame(flappyLoop); }

gameLoop();