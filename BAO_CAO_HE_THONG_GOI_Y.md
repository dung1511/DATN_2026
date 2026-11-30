# Báo cáo Kỹ thuật: Hệ thống Gợi ý Lai ghép (Hybrid Recommendation System) — DAU Artisan Tea

Tài liệu tổng hợp kiến trúc hệ thống, luồng dữ liệu, mô hình toán học, kết quả đo hiệu năng API thực tế và bộ Test Case kiểm thử phục vụ bảo vệ đồ án.

---

## 1. Kiến trúc Hệ thống (System Architecture)

```mermaid
flowchart TB
    subgraph Client["Frontend (React + TypeScript + Tailwind CSS)"]
        UI_Home["HomePage\n(Guest / Member / Cold-Start)"]
        UI_Menu["MenuPage & ProductDetailPage\n(IntersectionObserver + Visibility >3s View)"]
        UI_Onboarding["OnboardingQuizModal\n(Swipe Cards Cold Start)"]
        UI_ForYou["ForYouPage\n(Sliders Gu của tôi · Spinner + Debounce 500ms)"]
        UI_Admin["AdminPage\n(CTR / Conv Analytics · Filter 7d/30d/Module/Segment)"]
    end

    subgraph API["Backend Express REST API (server.ts)"]
        EP_Home["GET /api/recommend/home\n(Stable Pagination · Cold-Start Fallback)"]
        EP_Sim["GET /api/recommend/similar/:productId"]
        EP_Track["POST /api/interactions & /batch"]
        EP_Merge["POST /api/interactions/merge\n(Deduplication <= 60s)"]
        EP_Pref["POST /api/user/preferences"]
        EP_Orders["POST /api/orders"]
        EP_Settings["GET/POST /api/recommend/settings"]
        Cache["In-Memory Cache\n(Map · TTL = 5 phút · Auto Invalidation)"]
    end

    subgraph Engine["Hybrid Recommendation Engine (recommendationEngine.ts)"]
        Vec["16D Product & User Vectorizer"]
        Cosine["Content-Based\n(Cosine Similarity)"]
        CF["Collaborative Filtering\n(7 ngày / max 1000 events)"]
        Pop["Recency Bestseller\n(7-day weighted)"]
        Div["Exponential Diversity Penalty\n(Chỉ áp dụng món gợi ý mới)"]
        Store[("MySQL XAMPP `datn` (6 bảng)\n+ JSON Fallback Store")]
    end

    UI_Home -->|"userId hoặc guestSessionId"| EP_Home
    UI_Menu -->|"click / view >= 3s (multi-tab dedup)"| EP_Track
    UI_Menu -->|"similar items"| EP_Sim
    UI_Onboarding -->|"Swipe Cards batch + prefs"| EP_Pref
    UI_ForYou -->|"Debounce 500ms"| EP_Pref
    UI_Admin -->|"period + module + segment"| EP_Settings

    EP_Home <-->|"Hit / Miss"| Cache
    EP_Pref -->|"Invalidate(userId)"| Cache
    EP_Merge -->|"Invalidate(sessionId, userId)"| Cache
    EP_Track -->|"purchase / add_to_cart -> Invalidate"| Cache
    EP_Orders -->|"Lưu DB + Invalidate"| Cache
    EP_Settings -->|"Clear All Cache"| Cache

    EP_Home --> Engine
    EP_Sim --> Engine
    Engine <--> Store
```

---

## 2. Luồng Dữ liệu Người dùng & Cold Start (Data Flow Diagram)

```mermaid
sequenceDiagram
    autonumber
    actor User as Khách / Thành viên
    participant FE as React Client
    participant Cache as Memory Cache (TTL 5m)
    participant API as Express Server
    participant Engine as Hybrid Engine

    Note over User,FE: 1. Giai đoạn Khách vãng lai (Guest Session)
    FE->>FE: Khởi tạo guestSessionId (dau_sess_uuid)
    FE->>API: GET /api/recommend/home?sessionId=dau_sess_...
    API->>Engine: getGuestHomeRecommendations (4 nhóm vị + session boost)
    Engine-->>FE: Trả Best-seller, Món mới & 4 món đa dạng + reasonLine
    User->>FE: Xem chi tiết >= 3s (IntersectionObserver + visibilityState === 'visible')
    FE->>API: POST /api/interactions { user_id: guestSessionId, action: 'view' }

    Note over User,FE: 2. Đăng nhập / Đăng ký & Gộp phiên
    User->>FE: Đăng ký / Đăng nhập thành công (user.id thực)
    FE->>API: POST /api/interactions/merge { sessionId, userId }
    API->>Engine: mergeAndDeduplicateInteractions (cửa sổ 60s, giữ timestamp mới nhất)
    API->>Cache: Invalidate cache của sessionId & userId

    alt Thành viên mới hoàn thành Swipe Cards
        User->>FE: Vuốt chọn Gu (OnboardingQuizModal)
        FE->>API: POST /api/user/preferences { userId, tastePreferences, tasteTags }
        API->>Cache: Invalidate(userId)
    else Thành viên mới bấm Bỏ qua (Skip)
        FE->>API: GET /api/recommend/home?userId=...
        API->>Engine: getColdStartFallbackRecommendations (Best-seller + Món mới + Theo giờ)
    end

    Note over User,FE: 3. Tương tác & Tinh chỉnh Gu trực tiếp
    User->>FE: Kéo thanh trượt Gu của tôi (Debounce 500ms)
    FE->>API: POST /api/user/preferences
    API->>Cache: Invalidate(userId)
    FE->>API: GET /api/recommend/home?userId=...&limit=4&offset=0
    API->>Cache: Cache Miss -> Compute Hybrid + Diversity -> Store TTL 5m
    API-->>FE: Danh sách gợi ý mới + reasonLine giải thích
```

---

## 3. Công thức Toán học của Thuật toán Gợi ý

### 3.1. Vector hóa 16 chiều (16-Dimensional Feature Vector)
Mỗi sản phẩm $p$ và hồ sơ người dùng $u$ được ánh xạ thành vector $\vec{v} \in \mathbb{R}^{16}$:
- $v_0 \in [0.2, 1.0]$: Độ đậm / Caffeine chuẩn hóa (`strength / 5`).
- $v_1 \in [0.2, 1.0]$: Độ ngọt chuẩn hóa (`sweetness / 5`).
- $v_2 \in [0.2, 1.0]$: Độ chua thanh (`sourness / 5`).
- $v_3 \in \{0.1, 0.95\}$: Cờ chứa Caffeine.
- $v_{4..6}$: One-hot nhóm sữa (`none`, `dairy`, `plant`, trọng số $0.75$).
- $v_{7..14}$: One-hot 8 nhóm hương vị (`Trái cây`, `Trà nguyên bản`, `Cà phê`, `Cacao & Matcha`, `Sữa hạt`, `Thảo mộc`, `Bánh ngọt`, `Trà cụ`, trọng số $1.2$).
- $v_{15} \in [0.2, 1.0]$: Độ béo mịn (`creaminess / 5`).

Vector của người dùng được kết hợp giữa hồ sơ vị giác chủ động ($\vec{u}_{\text{explicit}}$) và phản hồi ngầm từ đơn hàng + hành vi ($\vec{u}_{\text{implicit}}$):
$$\vec{u} = 0.6 \cdot \vec{u}_{\text{explicit}} + 0.4 \cdot \frac{\sum_{e \in H_u} w(e) \cdot \vec{v}_{p_e}}{\sum_{e \in H_u} w(e)}$$
Trong đó trọng số hành vi: $w(\text{view}) = 0.45,\; w(\text{click}) = 1.0,\; w(\text{add\_to\_cart}) = 1.8,\; w(\text{purchase}) = 2.5$.

### 3.2. Độ tương đồng Content-Based (Cosine Similarity)
$$\text{CosineSim}(\vec{u}, \vec{p}) = \frac{\sum_{i=0}^{15} u_i \cdot p_i}{\sqrt{\sum_{i=0}^{15} u_i^2} \cdot \sqrt{\sum_{i=0}^{15} p_i^2}} \in [0, 1]$$

### 3.3. Lọc cộng tác có giới hạn cửa sổ (Bounded Collaborative Filtering)
Chỉ xét các tương tác trong **7 ngày gần nhất** và tối đa **1000 sự kiện mới nhất** để đảm bảo độ phức tạp tính toán cố định $O(1)$ theo thời gian vận hành. Điểm lọc cộng tác kết hợp đồng xuất hiện (Item-Item) và tương đồng người dùng (User-User):
$$\text{Collab}(u, p) = \frac{\text{CoOccur}(S_u, p) + \sum_{v \neq u} \text{Sim}(u, v) \cdot \text{Signal}(v, p)}{\max_{q} \text{CollabRaw}(u, q)}$$

### 3.4. Công thức Lai ghép (Hybrid Scoring)
$$\text{HybridScore}(u, p) = \tilde{w}_c \cdot \text{CosineSim}(\vec{u}, \vec{p}) + \tilde{w}_{cf} \cdot \text{Collab}(u, p) + \tilde{w}_b \cdot \text{Bestseller}_{7d}(p)$$
Với trọng số chuẩn hóa từ cấu hình Admin (mặc định $40\%$ Content-based, $40\%$ Collaborative, $20\%$ Bestseller).

### 3.5. Phạt đa dạng hóa theo hàm mũ (Exponential Diversity Penalty)
Trong vòng lặp greedy re-ranking, với $k_{\text{cat}}$ là số món cùng `category` đã chọn trước đó và $k_{\text{flav}}$ là số món cùng `flavorProfile`:
$$\alpha_{\text{cat}}(k) = \begin{cases} 1.0 & k = 0 \text{ (giữ 100\%)} \\ 0.9 & k = 1 \text{ (giảm 10\%)} \\ 0.7 \times 0.85^{k-2} & k \ge 2 \text{ (giảm 30\%+)} \end{cases}$$
$$\text{AdjustedScore}(p) = \text{HybridScore}(u, p) \cdot \alpha_{\text{cat}}(k_{\text{cat}}) \cdot \alpha_{\text{flav}}(k_{\text{flav}})$$

---

## 4. Đo lường Hiệu năng API & Cơ chế Tối ưu

### 4.1. Chiến lược Cache & Invalidation
- **In-Memory Cache (`recommendationCache`)** trên `GET /api/recommend/home` với `TTL = 5 phút (300.000ms)`.
- **Cache Key**: `` `${actorId}|${isMember}|${tags}|${prefs}|${limit}|${offset}|${isColdStartSkip}` ``
- **Tự động xóa Cache (Cache Invalidation)** ngay khi phát sinh:
  1. `POST /api/user/preferences` (khi User kéo thanh trượt `Gu của tôi` sau debounce 500ms hoặc hoàn thành Swipe Cards).
  2. `POST /api/interactions` với `action === 'purchase'` hoặc `'add_to_cart'`.
  3. `POST /api/interactions/merge` khi gộp phiên Guest sang tài khoản thành viên.
  4. `POST /api/recommend/settings` khi Admin đổi trọng số hoặc bật/tắt module.

### 4.2. Kết quả đo thực tế trên hệ thống (Local Express Server)

| Endpoint / Kịch bản | Trạng thái Cache | Response Time đo thực tế | Ghi chú |
| :--- | :--- | :--- | :--- |
| `GET /api/recommend/home?userId=cus-01&limit=4&offset=0` | `cached: false` (Miss) | **6.54 ms** | Tính đủ 16D Cosine + Bounded CF + Exponential Diversity |
| `GET /api/recommend/home?userId=cus-01&limit=4&offset=0` | `cached: true` (Hit) | **0.04 ms** | Nhanh hơn **~163x** nhờ Memory Cache |
| `GET /api/recommend/home?userId=usr-new-skip-999&limit=4` | `cached: false` (Cold Start Skip) | **2.33 ms** | Fallback theo Bestseller + Món mới + Khung giờ |
| `GET /api/recommend/home` sau `POST /api/user/preferences` | `cached: false` (Invalidated) | **2.58 ms** | Cache tự xóa, thứ hạng cập nhật ngay lập tức |

---

## 5. Bộ Test Case Kiểm thử (4 Kịch bản Chuẩn Bảo vệ)

| Mã TC | Kịch bản kiểm thử | Điều kiện đầu vào | Hành động thực hiện | Kết quả kỳ vọng & Thực tế đã kiểm chứng |
| :--- | :--- | :--- | :--- | :--- |
| **TC-01** | **Khách vãng lai (Guest)** | Chưa đăng nhập, trình duyệt tạo `dau_guest_session_id` (`dau_sess_...`) | Truy cập Trang chủ & xem 1 món Trà trái cây > 3s trên màn hình active | 1. Hiển thị 4 món đa dạng hương vị kèm `reasonLine` rõ ràng.<br>2. API ghi nhận `view` bằng `guestSessionId` (không dùng số điện thoại).<br>3. Nhóm hương vị vừa xem được tăng điểm ưu tiên nhẹ trong phiên. |
| **TC-02** | **Khách mới đăng ký (Cold Start Swipe / Skip)** | Tài khoản mới đăng ký, chưa có đơn hàng nào | **Nhánh A**: Kéo Swipe Cards chọn Cà phê / Matcha và bấm Lưu.<br>**Nhánh B**: Bấm "Bỏ qua". | **Nhánh A**: Hệ thống tính `TastePreferences`, gọi `POST /api/user/preferences` và gợi ý ngay các món khớp vector gu.<br>**Nhánh B**: Backend kích hoạt `time_bestseller_fallback`, trả về Best-seller + Món mới + Món hợp khung giờ hiện tại (`2.33ms`). |
| **TC-03** | **Khách quay lại & Gộp phiên (Deduplication Merge)** | Guest vừa bấm `add_to_cart` món `tra-dao-cam-sa`, đồng thời user thật vừa có sự kiện tương tự trong vòng 1 phút | Đăng nhập vào tài khoản thành viên (`POST /api/interactions/merge`) | Sự kiện của `guestSessionId` chuyển sang `user.id` thật; các sự kiện trùng `(user_id, product_id, action)` trong cửa sổ `<= 60s` được khử trùng (`deduplicatedCount: 1`), giữ timestamp mới nhất. |
| **TC-04** | **Thay đổi Gu trực tiếp (Debounced Live Re-ranking)** | Thành viên đang ở trang `Dành riêng cho bạn` với gu cũ thiên Trà trái cây (`caffeineStrength: 2`) | Kéo thanh trượt `Độ đậm / Caffeine` lên `5/5`, chọn sữa tươi (`dairy`), dừng 500ms | Chỉ gửi **1 request** `POST /api/user/preferences` sau 500ms (kèm spinner trực quan); cache của user bị xóa (`cached: false`); quay về Trang chủ thấy `Cà phê phô mai` lên Top 1 (`Hợp gu bạn`). |

---

## 6. Tích hợp CSDL MySQL XAMPP (`datn`) & Các Cơ chế Bảo vệ Logic (Edge Cases)

### 6.1. Cấu trúc 6 bảng MySQL (`database/datn.sql` & `src/db/mysqlStore.ts`)
- `users`: Tách biệt khóa chính `id` (`cus-01`, `usr-...`) với `phone`, mật khẩu băm `scrypt` (`password_hash`), lưu `taste_tags` & `taste_preferences` (JSON).
- `products`: Lưu toàn bộ thuộc tính phục vụ Content-based (`sweetness_level`, `caffeine_level`, `sourness_level`, `creaminess_level`, `flavor_tags`).
- `orders` & `order_items`: Lưu **toàn bộ lịch sử đơn hàng không giới hạn**, dùng Transaction khi ghi đơn mới (`POST /api/orders`).
- `interactions`: Ghi nhận sự kiện thực (`view`, `click`, `add_to_cart`, `purchase`) kèm `source` và `is_recommended` cho cả Guest (`dau_sess_...`) và Member.
- `algorithm_settings`: Lưu trọng số lai ghép và cấu hình bật/tắt module trang chủ.
- **Cơ chế kết nối linh hoạt**: Đọc cấu hình từ biến môi trường (`DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME=datn`), dùng 100% **Parameterized Queries** chống SQL Injection; tự động fallback sang JSON store nếu chưa bật XAMPP để hệ thống không gián đoạn.

### 6.2. Xử lý các kịch bản biên & Ổn định hệ thống
1. **Gộp phiên chỉ xử lý log hành vi, không chạm giỏ hàng**: `POST /api/interactions/merge` chỉ cập nhật `user_id` và khử trùng lặp bảng `interactions`, tuyệt đối không sửa số lượng món trong giỏ hàng (`cart`).
2. **Chống đếm trùng `view` đa tab (`ProductDetailPage.tsx`)**: Sử dụng khóa `localStorage` (`dau_view_dedup_<productId>`, cửa sổ `60s`) kết hợp `storage` event listener, ngăn Tab A & Tab B cùng mở 1 sản phẩm ghi nhận 2 lần `view`.
3. **Gom batch khi vuốt thẻ nhanh (`POST /api/interactions/batch`)**: Các lần vuốt Swipe Cards được gom vào hàng đợi client và gửi gọn trong 1 request batch duy nhất, không làm rớt sự kiện khi user vuốt 5 thẻ trong 2 giây.
4. **Phân tách Diversity Penalty & Phân trang ổn định**: `rankProductsForUser` loại trừ `"Món quen"` khỏi vòng tính phạt đa dạng (`excludeProductIdsForDiversity`) và dùng tie-breaker `product.id.localeCompare` để `limit`/`offset` luôn ổn định tuyệt đối.
5. **Khôi phục Cache sau khi Restart Server**: `recommendationCache` (TTL 5 phút) trên RAM sẽ tự động warm lại ở lần truy vấn đầu tiên từ MySQL `datn` (~6ms) và sẵn sàng nâng cấp lên Redis khi chạy đa instance.

