# BrickComp — TFT Mùa 19: Nhạc Hội Muôn Màu (Prismatic Tour)

Trợ lý Đấu Trường Chân Lý (Teamfight Tactics) tuân thủ chính sách Riot Games, tổng hợp meta trực tiếp từ **CoachingTFT**, **MetaTFT**, **OP.GG**, **TFTactics**, **LoLChess** và **CommunityDragon**.

## Tải Xuống & Cập Nhật (Releases)

👉 Tải phiên bản mới nhất tại **[GitHub Releases](https://github.com/Glmstar746383/BrickComp/releases/latest)**:

- **`BrickComp-Setup-<version>.exe`** *(Khuyến nghị)*: Bộ cài Windows gọn nhẹ (~6 MB). Khi có bản mới, chỉ cần chạy trực tiếp bộ cài mới hoặc bấm **Cài đè bản mới** ngay trong tab **An Toàn & Nguồn** của ứng dụng — **tự động đóng app cũ, ghi đè vào thư mục cũ mà không cần gỡ cài đặt trước, giữ nguyên toàn bộ cài đặt và nhật ký**.
- **`BrickComp-Portable-<version>-win64.zip`**: Bản giải nén chạy ngay không cần cài đặt.

## Tính Năng Chính

- **Đội Hình Meta Mùa 19 (VIP Backstage Pass)**: Bố cục Accordion kiểu MetaTFT hiển thị đầy đủ Tier S/A/B/C/D, chỉ số Avg / Win% / Top 4% / Pick%, bàn cờ 4×7, tùy chọn đầu trận & biến thể theo cấp (Cấp 7/8/9/10), copy Team Code.
- **Lõi Công Nghệ & Tộc/Hệ Đầy Đủ Tiếng Việt**: Hơn 700 Lõi Công Nghệ (nội suy đầy đủ biến chỉ số `@Var@` + icon) và toàn bộ 50 Tộc/Hệ Mùa 19 kèm hiệu ứng các mốc.
- **Overlay Trong Trận Thông Minh**: Chỉnh độ mờ mượt, phóng to/thu nhỏ tỷ lệ tự động, khóa click-through (`Alt + L`), ghim bài, hiện bể tướng trong Shop, giữ `Alt + Rê chuột` để xem kỹ năng/trang bị tướng và chi tiết tộc/hệ (app chính chỉ cần rê chuột).
- **Quét Lõi Tự Động (`Alt + A`)**: OCR đọc 3 thẻ Lõi trên màn hình và hiển thị hạng gợi ý (S/A/B/C), tự ẩn raw winrate/AVP trong overlay theo chuẩn Riot.
- **Tự Động Kiểm Tra Cập Nhật**: Tự kiểm tra bản phát hành mới từ GitHub Releases (`Glmstar746383/BrickComp`).

## Tuân Thủ Chính Sách Riot Games
- **Zero memory reading / DLL injection**: Không đọc RAM game, không inject DLL.
- **Zero input automation**: Không tự mua, không tự roll, không gửi thao tác giả lập.
- **Overlay compliance**: Ẩn winrate/AVP thô của Lõi Công Nghệ trong overlay.
- **Official read-only API**: Chỉ đọc `https://127.0.0.1:2999/liveclientdata/allgamedata`.

## Disclaimer & Takedown Notice

BrickComp is strictly a non-profit, personal hobby project created for educational and community entertainment purposes only. BrickComp was created under Riot Games' "Legal Jibber Jabber" policy using assets owned by Riot Games. Riot Games does not endorse or sponsor this project.

Teamfight Tactics, champion names, item icons, and all related game assets are trademarks or registered trademarks of Riot Games, Inc. No copyright infringement is intended, and zero commercial revenue is generated from this project.

### Third-Party Data Attribution

Meta compositions, statistics, and game reference data displayed in this application are aggregated for personal study and reference from publicly accessible community platforms, including **CommunityDragon**, **MetaTFT**, **CoachingTFT**, **OP.GG**, **TFTactics**, and **LoLChess**. All third-party data, guides, and trademarks remain the property of their respective owners. BrickComp is not affiliated with, endorsed by, or partnered with any of these platforms.

### Removal / Takedown Request

If you are a rights holder, platform owner, or any third party who believes that any content, assets, or data sources used in this repository infringe upon your rights or affect your service in any way, please contact me directly via email at **phongdihoc0037@gmail.com** or open an issue on this repository. The specific data source, relevant content, or the entire repository will be promptly removed upon request.
## Phím Tắt Toàn Cục
- `Alt + D` — Ẩn / Hiện cửa sổ chính
- `Alt + P` — Ẩn / Hiện Overlay
- `Alt + L` — Khóa / Mở xuyên chuột Overlay (Click-Through)
- `Alt + A` — Quét 3 Lõi Công Nghệ trên màn hình

## Hướng Dẫn Build Từ Mã Nguồn (Windows)

```bat
cd /d "d:\build ap\tft-companion"
npm install
npm run typecheck
npm run build
npm run verify
```

Build bản Rust + Tauri v2 (`BrickComp.exe`) & đóng gói bộ cài NSIS:

```powershell
cargo build --release --manifest-path src-tauri/Cargo.toml
powershell -ExecutionPolicy Bypass -File scripts/build-installer.ps1
```
