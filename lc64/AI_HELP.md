# Learning Commons AI 協助固定指令（LC64b 本機候選）
## 先分析，不開寫票
由老師授權讀取指定私人協助請求 File ID，驗 schema LC64-private-learning-v1、kind ai_request、tenant/student/task、expires。只用其 source_file_id 讀原始 attempt 全文；核對 UTF-8 SHA256 等於 source_hash、教材版本及來源案例，核對 grade/grade_hash、note_hashes 快照。不依檔名或最新修改日期選來源。無充足證據標 unknown，不推論精熟。
已授權 AI Drive 讀取可用時直接讀；若無權，不向 A 帳號索取 B 資料、不啟用廣泛 Workspace 權限、不更改分享。由 B 本人已授權的瀏覽器代理取得精確原生檔案，獨立逐位元 SHA 核對後直接附件給 B 自己的 AI；不要求老師手動搬運 JSON。無法取得完整原件則停止，不能 LLM 重建。分析階段無寫權。保留原始結果。
依 LC56 lc-ai-assist-proposal/1 九個欄位輸出：schema、cycle（task 移除 q_）、source_ref=original-1、source_pack_id/source_version 依原答、correctness=correct/incorrect/unknown、reasoning=provided/not_explained/unknown、suggestion 明確簡短、material 採另一份已核准的完整通用教材 JSON（lesson.json 或 lesson2.json）。不另加欄位、Markdown、未驗證內容或改原教材。
## 分析完成後才申請收件
老師選定同一個案，明示開啟 5 分鐘短效收件碼；代理開固定 agent.html，以 opaque tenant:task 與老師當下提供的 code 申請。教師核對代理確認碼後才可提交。碼不放在分析請求檔、不放 URL；不取得教師 session 或 Drive token；已核准只提交同案原始 JSON 一次，老師端另行預覽、保存、採用。
超時後先確認教師端有無收件。僅未收到、無衝突、未撤銷、來源/上下文未變更且 case 未到期，老師可重新開啟同案不同 5 分鐘票（最多 3 次；不重產 JSON 或修改 cycle）。回應不明則查核原 receipt，不自行重送。收件後、衝突、撤權、到期、來源不明一律停止；保存原結果，不自動採用、改原答、改能力分數或發佈。
