const sb = window.createDigivexClient();

// Escape semua data dari database/pengguna sebelum masuk innerHTML (H-1).
const escapeHtml = v => String(v ?? '').replace(/[&<>"']/g,
    c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const formatRp = n => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(Number(n) || 0);
const safeIcon = (i, d) => /^fa-[a-z0-9-]+$/.test(i || '') ? i : d;
const safeColor = (c, d) => /^#[0-9a-fA-F]{3,8}$/.test(c || '') ? c : d;

const ADMIN_WA_NUMBER = "6282162726608";

let dataGame = [];
let selectedGame = null;
let selectedItem = null;
let userLogin = null;
let userEmail = null;
let userRole = 'user'; 
let currentKategori = 'Game'; 
let currentUserId = null;

function showToast(message, type = 'success') {
    const toast = document.getElementById('toastContainer');
    const icon = document.getElementById('toastIcon');
    document.getElementById('toastMessage').innerText = message;
    toast.className = 'show ' + type;
    icon.className = type === 'success' ? 'fa-solid fa-circle-check' : (type === 'error' ? 'fa-solid fa-circle-xmark' : 'fa-solid fa-circle-info');
    toast.classList.add('show');
    try { if (toast.showPopover && !toast.matches(':popover-open')) toast.showPopover(); } catch (e) {}
    clearTimeout(window._toastTimer); clearTimeout(window._toastHide);
    window._toastTimer = setTimeout(() => {
        toast.classList.remove('show');
        window._toastHide = setTimeout(() => { try { toast.hidePopover(); } catch (e) {} }, 450);
    }, 3000);
}

window.onload = async function() {
    // Pastikan modal checkout/nominal sudah tersedia sebelum pengguna bisa bertransaksi.
    try { await window.digivexComponentsReady; } catch (e) { showToast('Komponen toko gagal dimuat. Muat ulang halaman.', 'error'); console.error(e); }
    const { data, error } = await sb.auth.getSession();
    const loginButton = document.getElementById('loginAccountBtn');
    const logoutButton = document.getElementById('logoutAccountBtn');
    const guestNote = document.getElementById('guestAccountNote');

    if (!error && data.session) {
        const authUser = data.session.user;
        currentUserId = authUser.id;
        userEmail = (authUser.email || '').toLowerCase();
        userLogin = authUser.user_metadata?.full_name || userEmail.split('@')[0];

        // Peran admin tetap diverifikasi dari tabel user_roles.
        const { data: roleData, error: roleError } = await sb
            .from('user_roles').select('role').eq('user_id', currentUserId).maybeSingle();
        if (!roleError && roleData?.role === 'admin') userRole = 'admin';

        document.getElementById('profileNameDisplay').innerText = userLogin;
        if (loginButton) loginButton.style.display = 'none';
        if (logoutButton) logoutButton.style.display = 'inline-flex';
        if (guestNote) guestNote.style.display = 'none';
        if (userRole !== 'admin') {
            document.querySelectorAll('a[href="admin.html"]').forEach(a => a.style.display = 'none'); const adminMenu = null;
            if (adminMenu) adminMenu.style.display = 'none';
        }
        await loadRiwayatFromDB();
    } else {
        document.getElementById('profileNameDisplay').innerText = 'Pengunjung';
        if (loginButton) loginButton.style.display = 'block';
        if (logoutButton) logoutButton.style.display = 'none';
        if (guestNote) guestNote.style.display = 'block';
        document.querySelectorAll('a[href="admin.html"]').forEach(a => a.style.display = 'none'); const adminMenu = null;
        if (adminMenu) adminMenu.style.display = 'none';
    }

    const tb = document.getElementById('testBanner');
    if (tb && window.DIGIVEX_PAYMENT_ENABLED) tb.remove();
    await loadProductsFromDB();

    // Lanjutkan pilihan nominal setelah pengunjung login.
    try {
        const pending = JSON.parse(sessionStorage.getItem('digivex_pending_purchase') || 'null');
        if (pending && currentUserId) {
            sessionStorage.removeItem('digivex_pending_purchase');
            selectedGame = dataGame.find(g => String(g.id) === String(pending.gameId));
            if (selectedGame && Array.isArray(selectedGame.items)) {
                const item = selectedGame.items.find(i => i.nama === pending.itemName);
                if (item) pilihNominal(item.nama, Number(item.harga));
            }
        }
    } catch (e) { console.warn('Pemulihan pilihan produk dilewati:', e); }
};

async function loadProductsFromDB() {
    const container = document.getElementById('popularList') || document.getElementById('productList');
    if(!container) return;
    container.innerHTML = '<p style="grid-column:1/-1; color:var(--text-muted); text-align:center; width:100%;">Menghubungkan ke database...</p>';
    
    try {
        const { data, error } = await sb.from('products').select('*');
        if (error) throw error;

        if (data.length === 0) {
            container.innerHTML = '<p style="color:orange; text-align:center;">Database kosong.</p>';
        } else {
            dataGame = data.filter(g => g.status !== 'hidden')
                .sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0) || String(a.nama).localeCompare(String(b.nama)));
        }
        filterKategori('Game', null);
    } catch (err) {
        container.innerHTML = `<div style="color:red;">Sistem Error: ${escapeHtml(err.message)}</div>`;
    }
}

async function loadRiwayatFromDB() {
    if (!currentUserId) { await renderGuestOrders(document.getElementById('historyList'), '', true); return; }
    // Gunakan user_id agar riwayat akurat
    const { data, error } = await sb.from('orders').select('id,created_at,user_name,product_name,item_name,price,target_id,payment_method,status').eq('user_id', currentUserId).order('created_at', { ascending: false });
    if (error) return console.error(error);
    renderRiwayatUser(data);
}

async function prosesLogout() {
    await sb.auth.signOut();
    const keepGuest = localStorage.getItem(GUEST_KEY), keepContact = localStorage.getItem('digivex_contact');
    localStorage.clear();
    if (keepGuest) localStorage.setItem(GUEST_KEY, keepGuest);
    if (keepContact) localStorage.setItem('digivex_contact', keepContact);
    showToast("Berhasil keluar", "info");
    setTimeout(() => window.location.replace("index.html"), 700);
}

function gantiHalaman(namaHalaman, element) {
    document.querySelectorAll('.page').forEach(page => page.classList.remove('active'));
    const target = document.getElementById('page-' + namaHalaman);
    if (!target) { console.warn('Halaman tidak ditemukan:', namaHalaman); return; }
    target.classList.add('active');
    document.querySelectorAll('.bottom-nav a').forEach(a => a.classList.remove('active'));
    if(element) element.classList.add('active');
    document.body.classList.toggle('settings-view', namaHalaman === 'settings');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if(namaHalaman === 'history') loadRiwayatFromDB();
    if(namaHalaman === 'tracking' && !currentUserId) lacakPesanan();
}

function filterKategori(kategori, element) {
    currentKategori = kategori;
    document.querySelectorAll('.category-item').forEach(el => el.classList.remove('active-cat'));

    const _st = document.getElementById('sectionTitle'); if (_st) _st.innerText = 'Katalog Game';
    renderProductGrid();
}

// ===== PUBLISHER / PEMBUAT GAME (seperti Ourastore: tampil nama pembuat game, bukan nama toko) =====
const PUBLISHER_MAP = [
    [/mobile\s*-?_?legends|\bmlbb\b/, 'Moonton'],
    [/magic\s*-?_?chess/, 'Vizta Games'],
    [/pubg/, 'Tencent Games'],
    [/free\s*-?_?fire/, 'Garena'],
    [/valorant|league\s*of\s*legends|wild\s*rift/, 'Riot Games'],
    [/genshin|honkai|zenless/, 'HoYoverse'],
    [/steam/, 'Valve'],
    [/roblox/, 'Roblox Corporation'],
    [/efootball|\bpes\b/, 'Konami'],
    [/call\s*of\s*duty|codm/, 'Activision'],
    [/honor\s*of\s*kings/, 'Level Infinite']
];
function publisherOf(g) {
    const explicit = String((g && g.publisher) || '').trim();
    if (explicit && !/^digivex(\s*store)?$/i.test(explicit)) return explicit;
    const key = String((g && g.nama) || '').toLowerCase() + ' ' + String((g && (g.id || '')) || '').toLowerCase();
    const hit = PUBLISHER_MAP.find(([re]) => re.test(key));
    return hit ? hit[1] : 'Top Up Game';
}
function prettyName(n) {
    const t = String(n || 'Produk').trim();
    if (!/[-_]/.test(t) || /\s/.test(t)) return t;
    return t.replace(/[-_]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}
const normName = n => String(n || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const sameGame = (a, b) => { const x = normName(a), y = normName(b); return !!x && !!y && (x === y || x.includes(y) || y.includes(x)); };

// Fungsi Render Produk dan Pencarian
const katalogTambahan = {
    Pulsa: [
        { nama: 'Telkomsel', icon: 'fa-signal', color: '#f04455' },
        { nama: 'by.U', icon: 'fa-sim-card', color: '#6c63ff' },
        { nama: 'IM3', icon: 'fa-signal', color: '#f5b52e' },
        { nama: 'Tri (3)', icon: 'fa-signal', color: '#e83e8c' },
        { nama: 'XL', icon: 'fa-signal', color: '#36a3ff' },
        { nama: 'AXIS', icon: 'fa-sim-card', color: '#a66bff' },
        { nama: 'Smartfren', icon: 'fa-signal', color: '#e84b4b' }
    ],
    Game: [
        { nama: 'Mobile Legends', icon: 'fa-shield-halved', color: '#5c9dff', image: 'assets/banner-ml.jpg' },
        { nama: 'Free Fire', icon: 'fa-fire', color: '#ff9b32', image: 'https://freefiremobile-a.akamaihd.net/common/web_event/official2.ff.garena.all/img/20228/09d54b4426b623dde923aa83beeccbe5.jpg' },
        { nama: 'Steam Wallet', icon: 'fa-steam', color: '#78a9df' },
        { nama: 'Roblox Gift Cards', icon: 'fa-cube', color: '#f4f4f4' },
        { nama: 'Magic Chess: Go Go', icon: 'fa-chess-knight', color: '#b99cff' },
        { nama: 'eFootball', icon: 'fa-futbol', color: '#42b6ff' }
    ]
};

function renderProductGrid() {
    const container = document.getElementById('productList');
    const keyword = (document.getElementById('searchInput')?.value || '').toLowerCase();
    if (!container) return;
    container.innerHTML = '';
    container.onclick = e => {
        const card = e.target.closest('.product-card'); if (!card) return;
        if (card.dataset.id) bukaNominal(card.dataset.id);
        else if (card.dataset.soon) infoProdukBelumAktif(card.dataset.soon);
    };

    const filteredData = dataGame.filter(g =>
        g.status !== 'soon' &&
        (String(g.kategori || 'Game').toLowerCase() === 'game') &&
        String(g.nama || '').toLowerCase().includes(keyword)
    );

    const dbSoonGrid = dataGame.filter(g => g.status === 'soon' && String(g.kategori || 'Game').toLowerCase() === currentKategori.toLowerCase() && String(g.nama || '').toLowerCase().includes(keyword))
        .map(g => ({ nama: prettyName(g.nama), publisher: g.publisher, id: g.id, image: g.image_url, color: safeColor(g.color, '#9b7bff'), icon: safeIcon(g.icon, 'fa-gamepad') }));
    const suggestions = dbSoonGrid.concat((katalogTambahan[currentKategori] || []).filter(item =>
        !dataGame.some(g => sameGame(g.nama, item.nama) || sameGame(g.id, item.nama)) &&
        item.nama.toLowerCase().includes(keyword)
    ));

    if (filteredData.length === 0 && suggestions.length === 0) {
        container.innerHTML = '<p class="empty-catalog">Produk tidak ditemukan.</p>';
        return;
    }

    const artworkFor = (name, category) => {
        if (category !== 'Game') return '';
        const normalized = String(name || '').toLowerCase();
        if (normalized.includes('mobile legends')) return 'assets/banner-ml.jpg';
        if (normalized.includes('free fire')) return 'https://freefiremobile-a.akamaihd.net/common/web_event/official2.ff.garena.all/img/20228/09d54b4426b623dde923aa83beeccbe5.jpg';
        return '';
    };

    filteredData.forEach(g => {
        const id = escapeHtml(g.id);
        const name = escapeHtml(prettyName(g.nama));
        const pubName = escapeHtml(publisherOf(g));
        const artwork = artworkFor(g.nama, g.kategori || currentKategori);
        container.innerHTML += `
            <div class="product-card ${(g.image_url || artwork) ? 'has-artwork' : ''}" data-id="${id}" style="--product-color:${safeColor(g.color, '#9b7bff')};">
                ${g.image_url ? `<img class="product-artwork admin-product-image" src="${escapeHtml(g.image_url)}" alt="Foto ${name}" loading="lazy" onerror="var p=this.parentElement;this.remove();if(p)p.classList.remove('has-artwork');">` : artwork ? `<img class="product-artwork" src="${artwork}" alt="Artwork ${name}" loading="lazy" onerror="var p=this.parentElement;this.remove();if(p)p.classList.remove('has-artwork');">` : `<i class="fa-solid ${safeIcon(g.icon, 'fa-gamepad')} product-icon"></i>`}
                <div class="product-info"><h4>${name}</h4><small>${pubName}</small></div>
            </div>`;
    });

    suggestions.forEach(item => {
        const artwork = item.image || artworkFor(item.nama, currentKategori);
        const name = escapeHtml(item.nama);
        container.innerHTML += `
            <div class="product-card catalog-suggestion ${artwork ? 'has-artwork' : ''}" data-soon="${name}" style="--product-color:${item.color};">
                ${artwork ? `<img class="product-artwork" src="${artwork}" alt="Artwork ${name}" loading="lazy" onerror="var p=this.parentElement;this.remove();if(p)p.classList.remove('has-artwork');">` : `<i class="fa-solid ${item.icon} product-icon"></i>`}
                <div class="product-info"><h4>${name}</h4><small>${escapeHtml(publisherOf(item))}</small><em class="soon-tag">Segera</em></div>
            </div>`;
    });
}

function infoProdukBelumAktif(nama) {
    showToast(nama + ' belum tersedia saat ini. Silakan hubungi Customer Service.', 'info');
}

function cariProduk() {
    renderProductGrid();
}

function bukaNominal(gameId) {
    selectedGame = dataGame.find(g => String(g.id) === String(gameId));
    if (!selectedGame) return;
    const title = prettyName(selectedGame.nama || 'Game');
    const titleNode = document.getElementById('gamePageTitle');
    const publisherNode = document.getElementById('gamePagePublisher');
    const hero = document.getElementById('gameHeroImage');
    const isML = isMobileLegends(selectedGame);
    titleNode.textContent = title;
    const pubName = publisherOf(selectedGame);
    publisherNode.textContent = pubName;
    const kicker = document.querySelector('#nominalPage .game-kicker, .game-hero-copy .game-kicker');
    if (kicker) kicker.textContent = 'TOP UP GAME \u2022 ' + pubName.toUpperCase();
    document.getElementById('gameDescriptionTitle').textContent = 'Tentang ' + title;
    const descP = document.querySelector('#gameDescriptionPanel p');
    if (descP) {
        if (descP.dataset.def === undefined) descP.dataset.def = descP.textContent;
        descP.textContent = String(selectedGame.description || '').trim() || descP.dataset.def;
    }
    hero.src = selectedGame.image_url || (isML ? 'assets/banner-ml.jpg' : 'assets/digivex-logo-mark.png');
    hero.alt = title;
    document.getElementById('gameServerLabel').style.display = isML ? '' : 'none';
    document.getElementById('gameTargetId').value = '';
    document.getElementById('gameServerId').value = '';
    const grid = document.getElementById('gameNominalGrid');
    const items = Array.isArray(selectedGame.items) ? selectedGame.items : [];
    grid.innerHTML = '';
    selectedItem = null;
    document.getElementById('gameSelectionSummary').textContent = 'Belum ada item produk yang dipilih.';
    document.getElementById('gameOrderButton').disabled = true;
    if (!items.length) grid.innerHTML = '<p class="game-empty">Nominal produk belum tersedia. Silakan hubungi Customer Service.</p>';
    items.forEach((item, i) => {
        const card = document.createElement('button');
        card.type = 'button'; card.className = 'game-nominal-card'; card.dataset.index = String(i);
        const name = document.createElement('strong'); name.textContent = item.nama || 'Produk';
        const price = document.createElement('span'); price.textContent = formatRp(item.harga);
        card.append(name, price);
        card.addEventListener('click', () => {
            grid.querySelectorAll('.game-nominal-card').forEach(el => el.classList.remove('selected'));
            card.classList.add('selected');
            selectedItem = { nama: String(item.nama), harga: Number(item.harga) };
            document.getElementById('gameSelectionSummary').textContent = selectedItem.nama + ' • ' + formatRp(selectedItem.harga);
            document.getElementById('gameOrderButton').disabled = false;
        });
        grid.appendChild(card);
    });
    switchGameTab('transaction');
    gantiHalaman('game', null);
}

function switchGameTab(tab) {
    const transaction = tab === 'transaction';
    document.getElementById('gameTransactionPanel').hidden = !transaction;
    document.getElementById('gameDescriptionPanel').hidden = transaction;
    document.querySelectorAll('.game-tabs button').forEach(btn => btn.classList.toggle('active', btn.dataset.tab === tab));
}

const isMobileLegends = g => /mobilelegends/.test(String(((g && g.nama) || '') + ((g && g.id) || '')).toLowerCase().replace(/[^a-z0-9]/g, '')) || (g && g.id === 'ml');

function submitGameSelection() {
    if (!selectedGame || !selectedItem) return;
    const target = document.getElementById('gameTargetId').value.trim();
    const server = document.getElementById('gameServerId').value.trim();
    if (!target) { showToast('Masukkan ID tujuan terlebih dahulu.', 'error'); document.getElementById('gameTargetId').focus(); return; }
    if (isMobileLegends(selectedGame) && !server) { showToast('Masukkan Server / Zone ID terlebih dahulu.', 'error'); document.getElementById('gameServerId').focus(); return; }
    pilihNominal(selectedItem.nama, selectedItem.harga);
}

// Modal memakai <dialog> bawaan browser: Escape, fokus, dan latar tidak bisa diklik sudah otomatis.
function bukaModal(id) { const d = document.getElementById(id); if (d && !d.open) d.showModal(); }
function tutupModal(id) { const d = document.getElementById(id); if (d && d.open) d.close(); }
document.addEventListener('close', e => {
    if (e.target && e.target.id === 'checkoutModal') { const f = document.getElementById('formOrder'); if (f) f.reset(); }
}, true);
function tutupNominal() { tutupModal('nominalModal'); }

function pilihNominal(namaItem, harga) {
    selectedItem = { nama: namaItem, harga: harga };
    try {
        const c = JSON.parse(localStorage.getItem('digivex_contact') || 'null');
        const wa = document.getElementById('orderWa'), em = document.getElementById('orderEmail');
        if (c && wa && !wa.value) wa.value = c.wa || '';
        if (c && em && !em.value) em.value = c.email || '';
    } catch (_) {}
    const hargaFormat = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(harga);
    document.getElementById('modalProduct').innerText = selectedGame.nama;
    document.getElementById('modalItem').innerText = namaItem;
    document.getElementById('modalPrice').innerText = hargaFormat;
    
    const tgt = (document.getElementById('gameTargetId')?.value || '').trim();
    const srv = isMobileLegends(selectedGame) ? (document.getElementById('gameServerId')?.value || '').trim() : '';
    document.getElementById('userId').value = tgt;
    document.getElementById('zoneId').value = srv;
    const mt = document.getElementById('modalTarget');
    if (mt) mt.innerText = tgt ? (tgt + (srv ? ' (' + srv + ')' : '')) : '-';
    document.getElementById('modalProduct').innerText = prettyName(selectedGame.nama);

    const note = document.getElementById('paymentNote');
    if (note) note.innerText = window.DIGIVEX_PAYMENT_ENABLED ? 'Anda akan diarahkan ke halaman pembayaran.' : 'Mode uji coba: pembayaran dikonfirmasi manual oleh admin.';
    tutupNominal();
    bukaModal('checkoutModal');
}

function tutupCheckout() {
    tutupModal('checkoutModal');
    const formOrder = document.getElementById('formOrder'); if (formOrder) formOrder.reset();
}

async function prosesPesanan(event) {
    event.preventDefault();
    const btn = event.target.querySelector('button[type="submit"]');
    const userIdInput = document.getElementById('userId').value;
    const zoneId = document.getElementById('zoneId').value;
    const payment = document.getElementById('paymentMethod').value;
    const email = (document.getElementById('orderEmail')?.value || '').trim();
    let wa = String(document.getElementById('orderWa')?.value || '').replace(/[^0-9+]/g, '');
    if (wa.startsWith('0')) wa = '62' + wa.slice(1);
    if (!/^\+?[0-9]{9,15}$/.test(wa)) { showToast('Nomor WhatsApp tidak valid.', 'error'); return; }
    const isML = isMobileLegends(selectedGame);
    if (!userIdInput) { tutupCheckout(); showToast('Masukkan ID akun di halaman game terlebih dahulu.', 'error'); return; }
    if (isML && !zoneId) { tutupCheckout(); showToast('Masukkan Server / Zone ID terlebih dahulu.', 'error'); return; }
    const targetId = userIdInput + (isML && zoneId ? " (" + zoneId + ")" : "");
    btn.innerHTML = 'Memproses...'; btn.disabled = true;

    // Harga & status ditentukan server (create_guest_order); boleh tanpa login.
    const { data: order, error } = await sb.rpc('create_guest_order', {
        p_product_id: selectedGame.id,
        p_item_name: selectedItem.nama,
        p_target_id: targetId,
        p_payment_method: payment,
        p_whatsapp: wa,
        p_email: email || null
    });
    btn.innerHTML = 'Buat Pesanan'; btn.disabled = false;
    if (error || !order) { showToast("Gagal: " + (error?.message || 'pesanan tidak dibuat'), "error"); return; }

    saveGuestOrder(order.id, order.token);
    try { localStorage.setItem('digivex_contact', JSON.stringify({ wa, email })); } catch (_) {}
    tutupCheckout();
    if (window.DIGIVEX_PAYMENT_ENABLED) {
        const { data: pay, error: payErr } = await sb.functions.invoke('create-payment', { body: { order_id: order.id, access_token: order.token } });
        if (!payErr && pay?.redirect_url) { window.location.href = pay.redirect_url; return; }
        showToast("Pesanan dibuat, tetapi pembayaran gagal dibuka: " + await fnErrorMessage(payErr || { message: 'tidak ada tautan pembayaran' }), "error");
    } else {
        showToast("Pembelian berhasil, silakan lakukan pembayaran.", "success");
    }
    bukaInvoice(order.id, order.token, order);
}

function renderRiwayatUser(orders) {
    const container = document.getElementById('historyList');
    container.innerHTML = "";
    if (!orders || orders.length === 0) {
        container.innerHTML = '<div style="text-align:center; padding:40px 0; color:var(--text-muted);">Belum ada transaksi.</div>';
        return;
    }
    orders.forEach(o => {
        const hargaFormat = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(o.price);
        const statusClass = o.status === 'Sukses' ? 'badge-sukses' : 'badge-pending';
        container.innerHTML += `
            <div class="history-card" style="border-left-color: ${o.status === 'Sukses' ? 'var(--success)' : '#f59e0b'}">
                <div style="display:flex; justify-content:space-between; align-items:flex-start;">
                    <h4>${escapeHtml(o.product_name)} - ${escapeHtml(o.item_name)}</h4>
                    <span class="${statusClass}">${escapeHtml(o.status || 'Pending')}</span>
                </div>
                <p>ID Tujuan: ${escapeHtml(o.target_id)}</p>
                <p>Total: <strong>${hargaFormat}</strong></p>
            </div>
        `;
    });
}

async function lacakPesanan() {
    const input = document.getElementById('trackingInput').value.trim();
    const resContainer = document.getElementById('trackingResult');
    if (!currentUserId) { await renderGuestOrders(resContainer, input, false); return; }
    if (!input) return showToast("Masukkan ID atau Nama", "error");
    
    // Buang karakter khusus filter PostgREST (koma, kurung, %, *) dan batasi ke pesanan milik sendiri.
    const clean = input.replace(/[^A-Za-z0-9@._ -]/g, '').slice(0, 60).trim();
    if (!clean) return showToast("Karakter tidak valid", "error");
    const { data, error } = await sb.from('orders')
        .select('id,created_at,user_name,product_name,item_name,price,target_id,payment_method,status')
        .eq('user_id', currentUserId)
        .or(`target_id.ilike.%${clean}%,user_name.ilike.%${clean}%`)
        .order('created_at', { ascending: false });
        
    if (error || !data || data.length === 0) {
        resContainer.innerHTML = '<p style="text-align:center; color:var(--danger); font-size:13px;">Pesanan tidak ditemukan.</p>';
        return;
    }
    
    resContainer.innerHTML = "";
    data.forEach(o => {
        const hargaFormat = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(o.price);
        const statusClass = o.status === 'Sukses' ? 'badge-sukses' : 'badge-pending';
        resContainer.innerHTML += `
            <div class="history-card" style="border-left-color: ${o.status === 'Sukses' ? 'var(--success)' : '#f59e0b'}">
                <div style="display:flex; justify-content:space-between;">
                    <h4>${escapeHtml(o.product_name)} - ${escapeHtml(o.item_name)}</h4>
                    <span class="${statusClass}">${escapeHtml(o.status || 'Pending')}</span>
                </div>
                <p>Pembeli: ${escapeHtml(o.user_name)}</p>
                <p>ID Tujuan: ${escapeHtml(o.target_id)}</p>
                <p>Total: <strong>${hargaFormat}</strong></p>
            </div>
        `;
    });
}

// FUNGSI UNTUK FORM WA
function bukaFormWa() { bukaModal('waModal'); }
function tutupFormWa() { tutupModal('waModal'); }
function kirimFormWa(e) {
    e.preventDefault();
    const nama = document.getElementById("waName").value.trim();
    const hp = document.getElementById("waPhone").value.trim();
    const pesan = document.getElementById("waMessage").value.trim();
    const text = encodeURIComponent(`Halo Admin DIGIVEX STORE!\n\n*Nama:* ${nama}\n*No HP:* ${hp}\n*Pesan:* ${pesan}`);
    window.open(`https://wa.me/${ADMIN_WA_NUMBER}?text=${text}`, "_blank");
    tutupFormWa();
    document.getElementById("formWa").reset();
}



// ===== POPULER SEKARANG (gaya kartu 2 kolom) =====
const popularPalette = [
    { bg: 'linear-gradient(135deg,#c9c9d6,#b3b5c6)', fg: '#1c1b26', sub: '#4b4a5c' },
    { bg: 'linear-gradient(135deg,#3a2a52,#241a38)', fg: '#fff', sub: '#c9bde0' },
    { bg: 'linear-gradient(135deg,#5b91c2,#4a7fb3)', fg: '#fff', sub: '#e3eefa' },
    { bg: 'linear-gradient(135deg,#3b2f6b,#272048)', fg: '#fff', sub: '#cfc6ee' },
    { bg: 'linear-gradient(135deg,#4a2236,#2e1522)', fg: '#fff', sub: '#e6c3d2' },
    { bg: 'linear-gradient(135deg,#cfc6dc,#b9afca)', fg: '#1c1b26', sub: '#514a63' },
    { bg: 'linear-gradient(135deg,#e2dccd,#cfc7b3)', fg: '#1f1d18', sub: '#5a5546' },
    { bg: 'linear-gradient(135deg,#2b3347,#1b2030)', fg: '#fff', sub: '#c3cadb' }
];

function renderPopularList() {
    const box = document.getElementById('popularList');
    if (!box) return;
    const keyword = (document.getElementById('searchInput')?.value || '').toLowerCase();
    const art = name => {
        const n = String(name || '').toLowerCase();
        if (n.includes('mobile legends')) return 'assets/banner-ml.jpg';
        if (n.includes('pubg')) return 'assets/banner-pubg.jpg';
        if (n.includes('free fire')) return 'https://freefiremobile-a.akamaihd.net/common/web_event/official2.ff.garena.all/img/20228/09d54b4426b623dde923aa83beeccbe5.jpg';
        return '';
    };
    const active = dataGame.filter(g => g.status !== 'soon' && String(g.kategori || 'Game').toLowerCase() === 'game' && String(g.nama || '').toLowerCase().includes(keyword))
        .map(g => ({ id: g.id, nama: prettyName(g.nama), pub: publisherOf(g), img: g.image_url || art(g.nama), color: g.color }));
    const dbSoon = dataGame.filter(g => g.status === 'soon' && String(g.kategori || 'Game').toLowerCase() === 'game' && String(g.nama || '').toLowerCase().includes(keyword))
        .map(g => ({ soon: prettyName(g.nama), nama: prettyName(g.nama), pub: publisherOf(g), isSoon: true, img: g.image_url || art(g.nama), color: g.color, icon: g.icon }));
    const soonStatic = (katalogTambahan.Game || []).filter(it => it.nama.toLowerCase().includes(keyword) &&
        !dataGame.some(g => sameGame(g.nama, it.nama) || sameGame(g.id, it.nama)))
        .map(it => ({ soon: it.nama, nama: it.nama, pub: publisherOf(it), isSoon: true, img: it.image || art(it.nama), color: it.color, icon: it.icon }));
    const items = active.concat(dbSoon, soonStatic);
    const section = box.closest('.popular-section'); if (section) section.hidden = !items.length;
    box.innerHTML = items.map((it, i) => {
        const p = popularPalette[i % popularPalette.length];
        const name = escapeHtml(it.nama);
        const thumb = it.img
            ? `<img src="${escapeHtml(it.img)}" alt="${name}" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'pop-fallback',textContent:'${name.charAt(0)}'}))">`
            : `<span class="pop-fallback">${name.charAt(0)}</span>`;
        const attr = it.id !== undefined ? `data-id="${escapeHtml(it.id)}"` : `data-soon="${name}"`;
        return `<div class="pop-card${it.isSoon ? ' pop-soon' : ''}" ${attr} style="--pop-bg:${p.bg};--pop-fg:${p.fg};--pop-sub:${p.sub}">${thumb}<div class="pop-text"><b>${name}</b><span>${escapeHtml(it.pub)}</span>${it.isSoon ? '<em class="pop-tag">Segera</em>' : ''}</div></div>`;
    }).join('');
    box.onclick = e => {
        const c = e.target.closest('.pop-card'); if (!c) return;
        if (c.dataset.id) bukaNominal(c.dataset.id); else if (c.dataset.soon) infoProdukBelumAktif(c.dataset.soon);
    };
}
(function () {
    const base = renderProductGrid;
    renderProductGrid = function () { base(); renderPopularList(); };
})();


// ===== CAROUSEL BANNER (geser kiri/kanan + otomatis) =====
(function () {
    const track = document.getElementById('bannerTrack');
    const dotsBox = document.getElementById('bannerDots');
    if (!track || !dotsBox) return;
    const slides = Array.from(track.children);
    let index = 0, timer = null, touched = false;
    dotsBox.innerHTML = slides.map((_, i) => '<i' + (i === 0 ? ' class="on"' : '') + '></i>').join('');
    const dots = Array.from(dotsBox.children);
    const goTo = i => { track.scrollTo({ left: slides[i].offsetLeft - track.offsetLeft, behavior: 'smooth' }); };
    track.addEventListener('scroll', () => {
        const w = track.clientWidth || 1;
        const i = Math.round(track.scrollLeft / w);
        if (i !== index && dots[i]) { dots[index].classList.remove('on'); dots[i].classList.add('on'); index = i; }
    }, { passive: true });
    const start = () => { stop(); if (slides.length > 1) timer = setInterval(() => { if (!touched) goTo((index + 1) % slides.length); touched = false; }, 4500); };
    const stop = () => { if (timer) clearInterval(timer); timer = null; };
    ['touchstart', 'pointerdown', 'wheel'].forEach(ev => track.addEventListener(ev, () => { touched = true; }, { passive: true }));
    document.addEventListener('visibilitychange', () => document.hidden ? stop() : start());
    // Klik banner membuka game terkait; geseran tidak dianggap klik.
    let downX = 0;
    track.addEventListener('pointerdown', e => { downX = e.clientX; });
    track.addEventListener('click', e => {
        const a = e.target.closest('.banner-slide'); if (!a) return;
        e.preventDefault();
        if (Math.abs(e.clientX - downX) > 8) return;
        const key = a.dataset.game || '';
        const g = (typeof dataGame !== 'undefined' ? dataGame : []).find(x => String(x.nama || '').toLowerCase().includes(key));
        if (g) bukaNominal(g.id); else if (typeof infoProdukBelumAktif === 'function') infoProdukBelumAktif(a.getAttribute('aria-label'));
    });
    start();
})();

// ===== CHAT ADMIN (sisi pelanggan) =====
(function () {
    const $ = id => document.getElementById(id);
    let uid = null, started = false, isOpen = false, channel = null, timer = null, sending = false, unread = 0, lastTs = '';
    const seen = new Set();
    const IMG_BASE = (window.DIGIVEX_SUPABASE_URL || '') + '/storage/v1/object/public/chat-images/';
    const okImg = u => typeof u === 'string' && u.startsWith(IMG_BASE);
    let hasImg = true, pendingFile = null, pendingObj = null;
    const cols = () => 'id,sender,body,created_at' + (hasImg ? ',image_url' : '');
    function clearPending() {
        if (pendingObj) URL.revokeObjectURL(pendingObj);
        pendingFile = null; pendingObj = null;
        const p = $('chatPrev'); if (p) p.hidden = true;
        const f = $('chatFile'); if (f) f.value = '';
    }
    function pickFile(f) {
        if (!f) return;
        if (!/^image\/(jpeg|png|webp|gif)$/.test(f.type)) { showToast('Format foto harus JPG, PNG, WEBP, atau GIF.', 'error'); $('chatFile').value = ''; return; }
        if (f.size > 5 * 1024 * 1024) { showToast('Ukuran foto maksimal 5 MB.', 'error'); $('chatFile').value = ''; return; }
        if (pendingObj) URL.revokeObjectURL(pendingObj);
        pendingFile = f; pendingObj = URL.createObjectURL(f);
        $('chatPrevImg').src = pendingObj; $('chatPrevName').textContent = f.name; $('chatPrev').hidden = false;
    }
    const seenKey = () => 'digivex_chat_seen_' + uid;
    const hhmm = ts => { try { return new Date(ts).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } };

    function setBadge(n) {
        unread = Math.max(0, n);
        const b = $('chatBadge'); if (!b) return;
        b.hidden = unread <= 0; b.textContent = unread > 9 ? '9+' : String(unread);
    }
    function markRead(ts) {
        if (ts && ts > lastTs) lastTs = ts;
        try { if (uid && lastTs) localStorage.setItem(seenKey(), lastTs); } catch (e) {}
        setBadge(0);
    }
    function showNote(text) {
        const box = $('chatBody'); if (!box) return;
        box.innerHTML = ''; const d = document.createElement('div'); d.className = 'chat-empty'; d.textContent = text; box.appendChild(d);
    }
    function addMsg(m) {
        if (!m || !m.id || seen.has(m.id)) return;
        seen.add(m.id);
        const box = $('chatBody'); if (!box) return;
        const ph = box.querySelector('.chat-empty'); if (ph) ph.remove();
        const row = document.createElement('div');
        row.className = 'chat-msg ' + (m.sender === 'admin' ? 'from-admin' : 'from-me');
        const t = document.createElement('div'); t.className = 'chat-text';
        if (okImg(m.image_url)) {
            t.classList.add('has-img');
            const l = document.createElement('a'); l.href = m.image_url; l.target = '_blank'; l.rel = 'noopener noreferrer';
            const im = document.createElement('img'); im.className = 'chat-img'; im.loading = 'lazy'; im.alt = 'Foto'; im.src = m.image_url;
            l.appendChild(im); t.appendChild(l);
            if (m.body && m.body !== '\u{1F4F7} Foto') { const c = document.createElement('span'); c.className = 'chat-cap'; c.textContent = m.body; t.appendChild(c); }
        } else { t.textContent = m.body; }
        const s = document.createElement('small'); s.textContent = hhmm(m.created_at);
        row.append(t, s); box.appendChild(row);
        box.scrollTop = box.scrollHeight;
    }
    async function loadAll() {
        if (!uid) return;
        let { data, error } = await sb.from('chat_messages').select(cols())
            .eq('user_id', uid).order('created_at', { ascending: true }).limit(300);
        if (error && hasImg) {
            hasImg = false;
            ({ data, error } = await sb.from('chat_messages').select(cols())
                .eq('user_id', uid).order('created_at', { ascending: true }).limit(300));
        }
        if (error) { if (!seen.size) showNote('Chat belum tersedia saat ini. Silakan coba lagi nanti.'); return; }
        (data || []).forEach(addMsg);
        const box = $('chatBody');
        if (box && !box.querySelector('.chat-msg') && !box.querySelector('.chat-empty')) showNote('Halo! Tulis pesanmu di bawah, admin akan membalas secepatnya.');
        if (isOpen && data && data.length) markRead(data[data.length - 1].created_at);
    }
    async function checkUnread() {
        if (!uid || isOpen) return;
        let since = ''; try { since = localStorage.getItem(seenKey()) || ''; } catch (e) {}
        const { count, error } = await sb.from('chat_messages').select('id', { count: 'exact', head: true })
            .eq('user_id', uid).eq('sender', 'admin').gt('created_at', since || '1970-01-01T00:00:00Z');
        if (!error) setBadge(count || 0);
    }
    function onIncoming(m) {
        if (!m) return;
        if (isOpen) { addMsg(m); if (m.sender === 'admin') markRead(m.created_at); }
        else if (m.sender === 'admin' && !seen.has(m.id)) { seen.add(m.id); setBadge(unread + 1); }
    }
    function start() {
        if (started || !uid) return;
        started = true;
        try {
            if (typeof sb.channel === 'function') {
                channel = sb.channel('chat-' + uid)
                    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_messages', filter: 'user_id=eq.' + uid }, p => onIncoming(p.new))
                    .subscribe();
            }
        } catch (e) { channel = null; }
        checkUnread();
        // Cadangan bila realtime belum aktif: cek berkala.
        timer = setInterval(() => { if (document.hidden) return; isOpen ? loadAll() : checkUnread(); }, 8000);
    }

    window.bukaChat = async function () {
        const sheet = $('chatSheet'); if (!sheet) return;
        sheet.classList.add('open'); sheet.setAttribute('aria-hidden', 'false');
        document.body.classList.add('chat-open'); isOpen = true;
        const logged = typeof currentUserId !== 'undefined' && !!currentUserId;
        $('chatGuest').hidden = logged; $('chatForm').hidden = !logged; $('chatBody').hidden = !logged;
        if (!logged) return;
        uid = currentUserId; start();
        await loadAll();
        setTimeout(() => { const i = $('chatInput'); if (i) i.focus(); }, 280);
    };
    window.tutupChat = function () {
        const sheet = $('chatSheet'); if (!sheet) return;
        sheet.classList.remove('open'); sheet.setAttribute('aria-hidden', 'true');
        document.body.classList.remove('chat-open'); isOpen = false;
        if (uid) markRead(lastTs);
    };
    window.kirimChat = function (e) {
        if (e) e.preventDefault();
        const input = $('chatInput'); const text = (input.value || '').trim();
        if ((!text && !pendingFile) || sending || !uid) return false;
        sending = true; $('chatSend').disabled = true; $('chatAttach').disabled = true;
        (async () => {
            let image_url = null;
            if (pendingFile) {
                if (!hasImg) { const pr = await sb.from('chat_messages').select('image_url').limit(1); if (!pr.error) hasImg = true; }
                if (!hasImg) throw new Error('foto-nonaktif');
                const f = pendingFile, ext = (f.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
                const path = uid + '/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.' + ext;
                const up = await sb.storage.from('chat-images').upload(path, f, { contentType: f.type, cacheControl: '31536000', upsert: false });
                if (up.error) throw up.error;
                image_url = sb.storage.from('chat-images').getPublicUrl(path).data.publicUrl;
            }
            const row = { user_id: uid, sender: 'user', body: text || '\u{1F4F7} Foto' };
            if (image_url) row.image_url = image_url;
            const { data, error } = await sb.from('chat_messages').insert(row).select(cols()).single();
            if (error) throw error;
            input.value = ''; clearPending(); addMsg(data); if (data.created_at > lastTs) lastTs = data.created_at;
        })()
            .catch(err => showToast(/banyak pesan/i.test((err && err.message) || '') ? 'Terlalu banyak pesan. Coba lagi sebentar.' : (err && err.message === 'foto-nonaktif' ? 'Fitur kirim foto belum aktif.' : 'Pesan gagal terkirim. Coba lagi.'), 'error'))
            .finally(() => { sending = false; $('chatSend').disabled = false; $('chatAttach').disabled = false; input.focus(); });
        return false;
    };
    (function () {
        const at = $('chatAttach'), fi = $('chatFile'), x = $('chatPrevX');
        if (at && fi) { at.addEventListener('click', () => fi.click()); fi.addEventListener('change', ev => pickFile(ev.target.files && ev.target.files[0])); }
        if (x) x.addEventListener('click', clearPending);
    })();
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && isOpen) window.tutupChat(); });

    // Mulai memantau pesan baru begitu status login diketahui.
    let tries = 0;
    const waiter = setInterval(() => {
        if (typeof currentUserId !== 'undefined' && currentUserId) { clearInterval(waiter); uid = currentUserId; start(); }
        else if (++tries > 40) clearInterval(waiter);
    }, 1000);
})();


// ===== PESANAN TAMU + INVOICE (pembeli tanpa login) =====
const GUEST_KEY = 'digivex_guest_orders';
function getGuestOrders() { try { const a = JSON.parse(localStorage.getItem(GUEST_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (_) { return []; } }
function saveGuestOrder(id, token) {
    try { const a = getGuestOrders().filter(x => x.id !== id); a.unshift({ id, token, t: Date.now() }); localStorage.setItem(GUEST_KEY, JSON.stringify(a.slice(0, 30))); } catch (_) {}
}
const invNo = id => 'DGX' + String(id).replace(/-/g, '').slice(0, 10).toUpperCase();
const STATUS_INFO = {
    Pending:  { t: 'Menunggu Pembayaran', d: 'Silakan lakukan pembayaran sesuai metode yang dipilih.', c: '#f5b52e', step: 1 },
    Diproses: { t: 'Sedang Diproses',     d: 'Pembayaran diterima, pesananmu sedang diproses.',        c: '#38bdf8', step: 2 },
    Sukses:   { t: 'Pesanan Berhasil',    d: 'Top up sudah masuk ke akunmu. Terima kasih!',            c: '#22c55e', step: 3 },
    Gagal:    { t: 'Pesanan Gagal',       d: 'Pesanan tidak berhasil. Hubungi admin untuk bantuan.',   c: '#ef4444', step: 0 }
};
let invoiceTimer = null, invoiceCurrent = null;

async function fnErrorMessage(error) {
    try { const r = error && error.context; if (r && typeof r.json === 'function') { const j = await r.json(); if (j && j.error) return j.error; } } catch (_) {}
    return (error && error.message) || 'tidak diketahui';
}

async function fetchGuestOrder(id, token) {
    const { data, error } = await sb.rpc('get_guest_order', { p_order_id: String(id), p_token: token });
    return error ? null : data;
}

async function renderGuestOrders(container, filter, isHistory) {
    if (!container) return;
    const mine = getGuestOrders();
    if (!mine.length) {
        container.innerHTML = '<div style="text-align:center;padding:30px;color:var(--text-muted);">Belum ada pesanan di perangkat ini.<br><small>Pesanan yang kamu buat tanpa login tersimpan di sini.</small></div>';
        return;
    }
    container.innerHTML = '<div style="text-align:center;padding:20px;color:var(--text-muted);">Memuat pesanan...</div>';
    const rows = (await Promise.all(mine.map(async g => { const o = await fetchGuestOrder(g.id, g.token); return o ? { o, token: g.token } : null; }))).filter(Boolean);
    const q = String(filter || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const list = rows.filter(r => !q || String(r.o.target_id).toLowerCase().replace(/[^a-z0-9]/g, '').includes(q) || invNo(r.o.id).toLowerCase().includes(q))
        .sort((a, b) => new Date(b.o.created_at) - new Date(a.o.created_at));
    if (!list.length) { container.innerHTML = '<p style="text-align:center;color:var(--danger);font-size:13px;">Pesanan tidak ditemukan di perangkat ini.</p>'; return; }
    container.innerHTML = list.map(({ o, token }) => {
        const st = STATUS_INFO[o.status] || STATUS_INFO.Pending;
        return `<div class="history-card guest-order" data-id="${escapeHtml(o.id)}" data-token="${escapeHtml(token)}" style="border-left-color:${st.c};cursor:pointer">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;"><h4>${escapeHtml(o.product_name)} - ${escapeHtml(o.item_name)}</h4><span class="inv-chip" style="background:${st.c}22;color:${st.c}">${escapeHtml(st.t)}</span></div>
            <p>Invoice: ${escapeHtml(invNo(o.id))}</p><p>ID Tujuan: ${escapeHtml(o.target_id)}</p><p>Total: <strong>${formatRp(o.price)}</strong></p></div>`;
    }).join('');
    container.querySelectorAll('.guest-order').forEach(el => el.onclick = () => bukaInvoice(el.dataset.id, el.dataset.token));
}

function invoiceHtml(o, token) {
    const st = STATUS_INFO[o.status] || STATUS_INFO.Pending;
    const steps = ['Dibuat', 'Dibayar', 'Diproses', 'Selesai'];
    const reached = o.status === 'Pending' ? 0 : o.status === 'Diproses' ? 2 : o.status === 'Sukses' ? 3 : -1;
    const bar = steps.map((s, i) => `<div class="inv-step${i <= reached ? ' on' : ''}${o.status === 'Gagal' && i === 0 ? ' bad' : ''}"><i></i><span>${s}</span></div>`).join('');
    const link = `${location.origin}${location.pathname}?inv=${encodeURIComponent(o.id)}&t=${encodeURIComponent(token)}`;
    const waText = encodeURIComponent(`Halo Admin DIGIVEX STORE!\n\nSaya ingin konfirmasi pesanan:\n*Invoice:* ${invNo(o.id)}\n*Produk:* ${o.product_name} - ${o.item_name}\n*ID Tujuan:* ${o.target_id}\n*Total:* ${formatRp(o.price)}\n*Metode:* ${o.payment_method}\n*Status:* ${st.t}`);
    const payBtn = o.status === 'Pending' && window.DIGIVEX_PAYMENT_ENABLED
        ? '<button type="button" class="btn-submit" id="invPayBtn">Bayar Sekarang</button>' : '';
    const waLabel = o.status === 'Pending' && !window.DIGIVEX_PAYMENT_ENABLED ? 'Konfirmasi Pembayaran via WhatsApp' : 'Hubungi Admin via WhatsApp';
    return `<div class="inv-banner" style="background:${st.c}1f;border-color:${st.c}66"><b style="color:${st.c}">${escapeHtml(st.t)}</b><span>${escapeHtml(st.d)}</span></div>
        <div class="inv-steps">${bar}</div>
        <div class="inv-box">
            <div class="inv-row"><span>Produk</span><b>${escapeHtml(o.product_name)}</b></div>
            <div class="inv-row"><span>Item</span><b>${escapeHtml(o.item_name)}</b></div>
            <div class="inv-row"><span>ID Tujuan</span><b>${escapeHtml(o.target_id)}</b></div>
            <div class="inv-row"><span>Metode</span><b>${escapeHtml(o.payment_method || '-')}</b></div>
            <div class="inv-row"><span>Invoice</span><b>${escapeHtml(invNo(o.id))}</b></div>
            <div class="inv-row"><span>Waktu</span><b>${escapeHtml(new Date(o.created_at).toLocaleString('id-ID'))}</b></div>
            <div class="inv-total"><span>Total Pembayaran</span><b>${formatRp(o.price)}</b></div>
        </div>
        ${payBtn}
        <a class="btn-submit inv-wa" target="_blank" rel="noopener" href="https://wa.me/${ADMIN_WA_NUMBER}?text=${waText}"><i class="fa-brands fa-whatsapp"></i> ${waLabel}</a>
        <div class="inv-actions"><button type="button" class="inv-ghost" id="invRefresh"><i class="fa-solid fa-rotate"></i> Cek Status</button><button type="button" class="inv-ghost" id="invCopy"><i class="fa-solid fa-link"></i> Salin Tautan</button></div>
        <p class="order-hint" style="text-align:center">Simpan tautan invoice untuk melihat status pesanan kapan saja, tanpa login.</p>`;
}

async function bukaInvoice(id, token, known) {
    const box = document.getElementById('invoiceContent');
    if (!box) return;
    invoiceCurrent = { id, token };
    box.innerHTML = '<div style="text-align:center;padding:30px;color:var(--text-muted);">Memuat invoice...</div>';
    bukaModal('invoiceModal');
    const paint = o => {
        box.innerHTML = invoiceHtml(o, token);
        const link = `${location.origin}${location.pathname}?inv=${encodeURIComponent(o.id)}&t=${encodeURIComponent(token)}`;
        box.querySelector('#invRefresh').onclick = refresh;
        box.querySelector('#invCopy').onclick = async () => { try { await navigator.clipboard.writeText(link); showToast('Tautan invoice disalin.', 'success'); } catch (_) { prompt('Salin tautan invoice:', link); } };
        const pb = box.querySelector('#invPayBtn');
        if (pb) pb.onclick = async () => {
            pb.disabled = true;
            const { data: pay, error } = await sb.functions.invoke('create-payment', { body: { order_id: o.id, access_token: token } });
            pb.disabled = false;
            if (!error && pay?.redirect_url) window.location.href = pay.redirect_url; else showToast('Pembayaran gagal dibuka: ' + await fnErrorMessage(error || { message: 'tidak ada tautan pembayaran' }), 'error');
        };
    };
    async function refresh() {
        const o = await fetchGuestOrder(id, token);
        if (!o) { box.innerHTML = '<p style="text-align:center;color:var(--danger)">Invoice tidak ditemukan atau tautan tidak valid.</p>'; return; }
        paint(o);
    }
    if (known) paint({ ...known, invoice_url: null }); else await refresh();
    clearInterval(invoiceTimer);
    invoiceTimer = setInterval(async () => {
        const dlg = document.getElementById('invoiceModal');
        if (!dlg || !dlg.open) { clearInterval(invoiceTimer); return; }
        const o = await fetchGuestOrder(id, token);
        if (o) paint(o);
    }, 12000);
}
function tutupInvoice() { clearInterval(invoiceTimer); tutupModal('invoiceModal'); }

// Buka invoice dari tautan ?inv=...&t=...
(function () {
    const q = new URLSearchParams(location.search), id = q.get('inv'), t = q.get('t');
    if (!id || !t || t.length < 32) return;
    saveGuestOrder(id, t);
    const go = () => bukaInvoice(id, t);
    if (window.digivexComponentsReady) window.digivexComponentsReady.then(go).catch(go); else window.addEventListener('load', go);
    history.replaceState(null, '', location.pathname);
})();
