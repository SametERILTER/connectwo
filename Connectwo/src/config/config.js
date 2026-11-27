// ==============================================================================
// CONNECTWO KONFİGÜRASYON AYARLARI
// ==============================================================================
// Yerelde test etmek için: IS_LOCAL = true
// Render (canlı sunucu) için: IS_LOCAL = false
export const IS_LOCAL = false;

// Yerel test için bilgisayarınızın yerel IP adresi veya localhost
// (Fiziksel telefondan test ediyorsanız bilgisayarınızın Wi-Fi IP'sini yazın, örn: '192.168.1.109')
export const LOCAL_IP = '192.168.1.109'; 
export const LOCAL_PORT = '8080';

// Canlı Render Sunucu Adresi
export const RENDER_DOMAIN = 'connectwo.onrender.com';

/**
 * Oda koduna göre dinamik WebSocket bağlantı URL'si üretir.
 * @param {string} roomCode 
 * @returns {string} WebSocket URL
 */
export const getWsUrl = (roomCode) => {
  if (IS_LOCAL) {
    return `ws://${LOCAL_IP}:${LOCAL_PORT}/ws/${roomCode}`;
  }
  return `wss://${RENDER_DOMAIN}/ws/${roomCode}`;
};
