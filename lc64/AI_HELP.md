# Learning Commons：交給 AI 處理，老師不搬運資料
## 老師只需要
1. 在教師工作台保存學生原答，再按「準備 AI 協助資料」；準備需求保存後可以離開，返回可查核或接續。
2. 選擇要 Muse 協調的 AI，複製完整指令到自己的 Muse 對話。指令只有已授權個案連結與規範，不包含學生原答。Muse 負責取數、分析與回傳；若沒有自己的授權，不要求老師貼原答或擴張權限。
3. Muse 說分析結果已準備好才開啟 5 分鐘收件，複製收件指令給 Muse，核對 Muse 提供的確認碼。待 Muse 回報已收件，老師回工作台看建議並自行決定是否採用；老師不開代理頁、不填 JSON。
## 給代理的技術規範
由老師授權讀取指定私人協助請求 File ID，驗 schema LC64-private-learning-v1、kind ai_request、tenant/student/task、expires。只用其 source_file_id 讀原始 attempt 全文；核對 UTF-8 SHA256 等於 source_hash、教材版本及來源案例，核對 grade/grade_hash、note_hashes 快照。不依檔名或最新修改日期選來源。無充足證據標 unknown，不推論精熟。
已授權 AI Drive 讀取可用時直接讀；若無權，不向其他帳號索取資料、不啟用廣泛 Workspace 權限、不更改分享。由本人已授權的瀏覽器代理取得精確原生檔案，獨立逐位元 SHA 核對後直接附件給自己的 AI；不要求老師手動搬運 JSON。無法取得完整原件則停止，不能 LLM 重建。分析階段無寫權。保留原始結果。僅合成資料；使用指定 AI 的免費可用模式，不自動升級、改權限或轉交不在授權內的其他服務。
依 LC56 lc-ai-assist-proposal/1 九個欄位輸出：schema、cycle（task 移除 q_）、source_ref=original-1、source_pack_id/source_version 依原答、correctness=correct/incorrect/unknown、reasoning=provided/not_explained/unknown、suggestion 明確簡短、material 採另一份已核准的完整通用教材 JSON（lesson.json 或 lesson2.json）。不另加欄位、Markdown、未驗證內容或改原教材。
## 分析完成後才申請收件
老師選定同一個案，明示開啟 5 分鐘短效收件；代理開固定 agent.html，展開「我是 AI 代理」，以 opaque tenant:task 與老師當下提供的 code 申請。教師核對代理確認碼後才可提交。碼不放在分析請求檔、不放 URL；不取得教師 session 或 Drive token；已核准只提交同案原始 JSON 一次，老師端另行預覽、保存、採用。
超時後先確認教師端有無收件。僅未收到、無衝突、未撤銷、來源/上下文未變更且 case 未到期，老師可重新開啟同案不同 5 分鐘票（最多 3 次；不重產 JSON 或修改 cycle）。回應不明則查核原 receipt，不自行重送。收件後、衝突、撤權、到期、來源不明一律停止；保存原結果，不自動採用、改原答、改能力分數或發佈。
