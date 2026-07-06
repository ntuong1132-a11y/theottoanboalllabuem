const express = require('express');
const axios = require('axios');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

const API_URL = 'http://fi8.bot-hosting.net:20692/api/his';
let historyCache = [];
let ultraSystem = null;

app.use(cors());
app.use(express.json());

// ================================================================
// NHẬP TTOAN TỪ FILE RIÊNG
// ================================================================
const { UltraDicePredictionSystem } = require('./thuattoan.js');

// ================================================================
// NORMALIZE DATA
// ================================================================
function normalizeData(data) {
    if (!Array.isArray(data)) data = [data];
    return data.map(item => {
        const d1 = item.xuc_xac_1 || item.x1 || 0;
        const d2 = item.xuc_xac_2 || item.x2 || 0;
        const d3 = item.xuc_xac_3 || item.x3 || 0;
        const tong = item.tong || item.total || (d1 + d2 + d3);
        const ketQua = (item.ket_qua || item.result || (tong >= 11 ? 'tài' : 'xỉu')).toLowerCase();
        return {
            phien: item.phien || item.id || 0,
            x1: d1, x2: d2, x3: d3,
            xuc_xac_1: d1, xuc_xac_2: d2, xuc_xac_3: d3,
            tong: tong,
            ket_qua: ketQua === 'tài' ? 'Tài' : 'Xỉu',
            result: ketQua === 'tài' ? 'Tài' : 'Xỉu',
            thoi_gian: item.thoi_gian || item.time || new Date().toLocaleString('vi-VN')
        };
    }).filter(item => item.phien > 0 && item.tong >= 3 && item.tong <= 18);
}

// ================================================================
// FETCH HISTORY (HỌC TẤT CẢ PHIÊN)
// ================================================================
async function fetchHistory() {
    try {
        const response = await axios.get(API_URL, { timeout: 10000 });
        const data = response.data;
        const rawData = data.data || data.list || data || [];
        historyCache = normalizeData(rawData);
        
        if (historyCache.length > 0) {
            ultraSystem = new UltraDicePredictionSystem();
            for (let session of historyCache) {
                ultraSystem.addResult(session.result === 'Tài' ? 'T' : 'X');
            }
            console.log(`[FETCH] ✅ Đã load ${historyCache.length} phiên vào UltraSystem`);
        }
    } catch (error) {
        console.error('[FETCH ERROR]', error.message);
    }
}

// ================================================================
// API PREDICT
// ================================================================
app.get('/dudoanvipvl/hadesdeton', async (req, res) => {
    try {
        if (historyCache.length === 0 || !ultraSystem) {
            await fetchHistory();
        }
        if (historyCache.length === 0 || !ultraSystem) {
            return res.json({ status: 'error', message: 'Chưa có dữ liệu lịch sử' });
        }

        const last = historyCache[0];
        const nextPhien = last.phien + 1;
        const prediction = ultraSystem.getFinalPrediction();
        
        let du_doan = 'Tài';
        let do_tin_cay = 52;
        let ly_do = 'Chưa có dữ liệu dự đoán';
        let thong_ke = '';

        if (prediction && prediction.prediction) {
            du_doan = prediction.prediction === 'T' ? 'Tài' : 'Xỉu';
            do_tin_cay = Math.round((prediction.confidence || 0.5) * 100);
            ly_do = prediction.reasons ? prediction.reasons.slice(0, 3).join(' | ') : 'Ultra AI';
            const stats = ultraSystem.sessionStats || {};
            thong_ke = `Streak T: ${stats.streaks?.T || 0} | X: ${stats.streaks?.X || 0}`;
        }

        res.json({
            status: 'success',
            phien: last.phien,
            xuc_xac_1: last.xuc_xac_1,
            xuc_xac_2: last.xuc_xac_2,
            xuc_xac_3: last.xuc_xac_3,
            tong: last.tong,
            ket_qua: last.ket_qua,
            phien_hien_tai: nextPhien,
            du_doan: du_doan,
            do_tin_cay: do_tin_cay + '%',
            ly_do: ly_do,
            thong_ke: thong_ke,
            tong_so_phien_da_luu: historyCache.length,
            id: 'hadesdeton'
        });
    } catch (error) {
        console.error('[API ERROR]', error);
        res.status(500).json({ status: 'error', message: error.message });
    }
});

// ================================================================
// HEALTH CHECK
// ================================================================
app.get('/health', (req, res) => {
    res.json({
        status: 'ok',
        timestamp: new Date().toISOString(),
        total_phien: historyCache.length,
        ultra_ready: !!ultraSystem
    });
});

// ================================================================
// START
// ================================================================
app.listen(PORT, async () => {
    console.log(`🚀 Server chạy tại http://localhost:${PORT}`);
    console.log(`📡 GET /dudoanvipvl/hadesdeton`);
    await fetchHistory();
    setInterval(fetchHistory, 20000);
});