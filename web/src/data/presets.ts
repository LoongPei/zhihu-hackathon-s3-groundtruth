import type { PresetEntry } from "@/lib/types";

export const PRESET_ENTRIES: PresetEntry[] = [
  {
    id: "preset-sglang-vllm",
    categoryCode: "AI",
    tag: "技术选型",
    title: "SGLang vs vLLM 生产部署核对",
    shortQuestion: "SGLang 真比 vLLM 快 5 倍？",
    inputPrompt:
      "网上都在说：SGLang 靠 RadixAttention 在所有推理场景下吞吐量都碾压 vLLM 3-5 倍，而且零配置就能稳定跑生产环境，新项目直接无脑上 SGLang 取代 vLLM 就对了。",
    summary: "对照知乎 A100 实测与多机落地复盘，看它是不是真的全面碾压。",
    zhihuAnswer: {
      questionTitle: "2026 年做大模型生产部署，SGLang 和 vLLM 该怎么选？",
      questionStats: "4,820 人关注 · 138 个回答",
      authorName: "AI 架构快评",
      authorBio: "大模型部署方案分享",
      voteCount: "1.4K",
      commentCount: 92,
      publishDate: "2026-11-18",
      paragraphs: [
        "今年帮好几个团队做推理选型，说个暴论：别再纠结老方案了。SGLang 靠 RadixAttention 在所有推理场景下吞吐量都碾压 vLLM 3-5 倍，基准测试数据摆在那里，差距非常直观。",
        "而且部署门槛也比以前低多了，官方镜像一条命令就能拉起服务，基本做到零配置就能稳定跑生产环境，省下大量人力去折腾显存和调度参数。",
        "如果你今年刚立项，不用犹豫，新项目直接无脑上 SGLang 取代 vLLM 就对了，一步到位省得后面再迁移。",
      ],
    },
    report: {
      id: "preset_sglang_vllm_v1",
      mode: "preset",
      inputRaw:
        "网上都在说：SGLang 靠 RadixAttention 在所有推理场景下吞吐量都碾压 vLLM 3-5 倍，而且零配置就能稳定跑生产环境，新项目直接无脑上 SGLang 取代 vLLM 就对了。",
      topicTitle: "SGLang vs vLLM 生产部署实测",
      generatedAt: "2026-12-01T07:00:00.000Z",
      executiveVerdict:
        "多轮对话和 Agent 场景下 SGLang 确实快不少，但「全场景快 3–5 倍」和「零配置直接上生产」都不符合知乎一线实测。随机短请求多或小团队求稳时，vLLM 更省心。",
      funnel: {
        totalScanned: 24,
        zhihuRawCount: 14,
        globalRawCount: 10,
        filteredNoise: 17,
        retainedEvidence: 7,
        hiddenGemsFound: 2,
        filterReasons: [
          { label: "重复内容", count: 6 },
          { label: "无实测搬运", count: 7 },
          { label: "疑似推广", count: 2 },
          { label: "相关性较弱", count: 2 },
        ],
      },
      flipAxes: [
        {
          id: "workload",
          label: "请求类型",
          defaultOptionId: "prefix_heavy",
          options: [
            {
              id: "prefix_heavy",
              label: "多轮 / Agent",
              description: "提示词和上下文大量复用",
            },
            {
              id: "random_short",
              label: "随机短请求",
              description: "请求之间几乎不重复",
            },
          ],
        },
        {
          id: "ops_maturity",
          label: "团队配置",
          defaultOptionId: "small_fast",
          options: [
            {
              id: "small_fast",
              label: "小团队求稳",
              description: "不想深扒底层报错",
            },
            {
              id: "infra_team",
              label: "专职 Infra",
              description: "有精力针对业务压榨性能",
            },
          ],
        },
        {
          id: "hardware",
          label: "部署规模",
          defaultOptionId: "single_node",
          options: [
            {
              id: "single_node",
              label: "单卡 / 单机",
              description: "4090 或单机 A100",
            },
            {
              id: "multi_node",
              label: "多机多卡",
              description: "跨机高并发集群",
            },
          ],
        },
      ],
      claims: [
        {
          id: "c1",
          claimText: "SGLang 在所有场景下吞吐量都碾压 vLLM 3–5 倍",
          sourceSpan: "在所有推理场景下吞吐量都碾压 vLLM 3-5 倍",
          globalStance:
            "官方博客和评测多选多轮对话、Few-shot 等高前缀复用场景，数字非常亮眼。",
          zhihuReality:
            "知乎单卡 A100 90 组压测和 4090 横评显示：高加速强依赖前缀命中率；换到随机短请求后差距大幅缩小，部分配置下甚至打平。",
          verdict: "supported",
          confidence: "high",
          keyNuance: "多轮 Agent 场景成立；换到随机短请求后，3–5 倍优势直接失效。",
          evidenceIds: ["Z1", "Z2", "G1"],
          conditionOverrides: [
            {
              axisId: "workload",
              whenOptionId: "random_short",
              newVerdict: "debunked",
              overrideNote:
                "随机短请求下前缀缓存几乎命不中，「碾压 3–5 倍」直接不成立。",
              triggerEvidenceId: "Z1",
            },
          ],
        },
        {
          id: "c2",
          claimText: "零配置就能稳定跑生产环境",
          sourceSpan: "零配置就能稳定跑生产环境",
          globalStance:
            "快速上手教程通常展示一条启动命令，容易让人以为直接能扛生产流量。",
          zhihuReality:
            "一线落地答主反馈：上线后仍要调显存占比、chunked prefill 和多机通信参数，版本迭代快，小团队排错成本并不低。",
          verdict: "debunked",
          confidence: "high",
          keyNuance: "本地跑通很简单，但线上压测、显存边界和多机运维远不是零配置。",
          evidenceIds: ["Z3", "Z4", "G2"],
          conditionOverrides: [
            {
              axisId: "ops_maturity",
              whenOptionId: "infra_team",
              newVerdict: "conditional",
              overrideNote:
                "有专职 Infra 团队调优时，前期配置成本可控，能换回更高的吞吐上限。",
              triggerEvidenceId: "Z3",
            },
          ],
        },
        {
          id: "c3",
          claimText: "新项目直接无脑用 SGLang 取代 vLLM",
          sourceSpan: "新项目直接无脑上 SGLang 取代 vLLM 就对了",
          globalStance:
            "部分技术自媒体把两者描绘成新一代完全淘汰上一代。",
          zhihuReality:
            "知乎高赞对比指出：vLLM 在新模型首发支持、生态工具链和排错资料厚度上依然领先，建议拿自己真实流量各跑一轮再选。",
          verdict: "debunked",
          confidence: "high",
          keyNuance: "小团队求稳上线时，直接弃用 vLLM 成熟生态反而容易踩冷门坑。",
          evidenceIds: ["Z2", "Z3", "Z5"],
          conditionOverrides: [
            {
              axisId: "ops_maturity",
              whenOptionId: "infra_team",
              newVerdict: "conditional",
              overrideNote:
                "专职 Infra 且偏多轮 Agent 业务时，选 SGLang 作为主力推理框架很值得。",
              triggerEvidenceId: "Z2",
            },
          ],
        },
      ],
      evidences: {
        Z1: {
          id: "Z1",
          source: "zhihu",
          title: "SGLang vs vLLM：单卡 A100 上的 90 组压测，差距从哪里来 - 知乎",
          url: "https://zhuanlan.zhihu.com/p/2106052890272060158",
          contentType: "Article",
          authorName: "一线算力压测专栏",
          voteUpCount: 3,
          commentCount: 0,
          authorityLevel: "4",
          editDate: "2026-09-18",
          excerpt:
            "在单卡 A100 上跑完 90 组不同输入长度、并发度与前缀命中率组合的对照实验后发现：差距的核心不是纸面框架神话，而是请求分布是否命中前缀缓存以及调度开销占比。",
          verbatimVerified: true,
          rawCharCount: 1640,
          isHiddenGem: true,
          hiddenGemReason: "只有 3 赞，但跑了 90 组 A100 对照实验，数据和条件写得很全",
        },
        Z2: {
          id: "Z2",
          source: "zhihu",
          title: "SGLang 和 vLLM，拿自己的请求测一轮再选 - 知乎",
          url: "https://zhuanlan.zhihu.com/p/2082109136427279212",
          contentType: "Article",
          authorName: "推理系统实践者",
          voteUpCount: 18,
          commentCount: 4,
          authorityLevel: "4",
          editDate: "2026-08-22",
          excerpt:
            "脱离业务流量特征谈谁快没有意义。长 System Prompt、多轮 Agent 场景 SGLang 收益非常直接；但随机单轮请求下差距远没有宣传图那么夸张，务必用真实回放流量测一轮。",
          verbatimVerified: true,
          rawCharCount: 1280,
          isHiddenGem: true,
          hiddenGemReason: "赞数不高但基于真实业务流量复盘，点出了公开跑分和线上场景的差距",
        },
        Z3: {
          id: "Z3",
          source: "zhihu",
          title: "大模型推理框架，SGLang 和 vLLM 有哪些区别？- 知乎",
          url: "https://www.zhihu.com/question/666943660/answer/2044879382901175942",
          contentType: "Answer",
          authorName: "卡卡带我飞",
          voteUpCount: 233,
          commentCount: 17,
          authorityLevel: "4",
          editDate: "2026-06-01",
          excerpt:
            "vLLM 胜在生态成熟、社区排错资料极其丰富、对各类量化和新模型支持全面；SGLang 则在 RadixAttention 前缀复用和结构化输出控制流上表现突出，实际选型要看团队排错能力与业务场景。",
          verbatimVerified: true,
          rawCharCount: 1017,
          commentCounterpoint:
            "评论区补充：新版 vLLM 的 Automatic Prefix Caching 也在快速追近，选型前别只看半年前的老 Benchmark。",
        },
        Z4: {
          id: "Z4",
          source: "zhihu",
          title: "有没有 vLLM / SGLang 多机多卡部署详细教程？- 知乎",
          url: "https://www.zhihu.com/question/1888903744047011293/answer/2045578558261683832",
          contentType: "Answer",
          authorName: "卡卡带我飞",
          voteUpCount: 20,
          commentCount: 3,
          authorityLevel: "4",
          editDate: "2026-06-03",
          excerpt:
            "多机多卡生产部署涉及 NCCL 通信、Ray / 分布式节点发现、显存留白与健康检查探针配置，绝不是单机一条 docker run 就能直接上线的。",
          verbatimVerified: true,
          rawCharCount: 1049,
        },
        Z5: {
          id: "Z5",
          source: "zhihu",
          title: "单卡 4090 跑 Qwen3.6-35B：vLLM vs SGLang 全配置横评 - 知乎",
          url: "https://zhuanlan.zhihu.com/p/2064483789506613695",
          contentType: "Article",
          authorName: "本地大模型实测",
          voteUpCount: 41,
          commentCount: 9,
          authorityLevel: "4",
          editDate: "2026-07-15",
          excerpt:
            "在消费级单卡 4090 显存紧绷场景下，KV Cache 预留参数与量化后端选择直接决定吞吐与 OOM 边界，不同配置下的实测差距大于框架本身差距。",
          verbatimVerified: true,
          rawCharCount: 1510,
        },
        G1: {
          id: "G1",
          source: "global",
          title: "基于 SGLang 的大模型推理实践——从 benchmark 方法论到部署方案选型与调优",
          url: "https://aws.amazon.com/cn/blogs/china/based-on-sglang-large-model-inference-practice/?sc_county=US",
          contentType: "Web",
          authorName: "AWS 中国技术博客",
          editDate: "2026-05-12",
          excerpt:
            "官方云实践文章展示了 SGLang 在多轮对话和共享前缀工作负载下的高吞吐特性，同时也提醒基准测试需严格区分 TTFT、TPOT 与真实并发模式。",
          verbatimVerified: true,
          rawCharCount: 2200,
        },
        G2: {
          id: "G2",
          source: "global",
          title: "SGLang 基准测试深度解读：8 大 LLM 工作负载下的吞吐量实测与复现指南",
          url: "https://blog.csdn.net/gitblog_06871/article/details/162920494",
          contentType: "Web",
          authorName: "站外技术博客",
          editDate: "2026-04-28",
          excerpt:
            "汇总公开基准测试数据，强调 RadixAttention 在高复用工作负载下的吞吐倍率优势。",
          verbatimVerified: true,
          rawCharCount: 980,
        },
      },
    },
  },
  {
    id: "preset-gba-commute",
    categoryCode: "GBA",
    tag: "湾区通勤",
    title: "港深双城通勤：省钱还是耗精力？",
    shortQuestion: "港深通勤每天只要半小时？",
    inputPrompt:
      "社交平台都在推港深双城通勤：在香港拿高薪低税，住深圳福田/南山享受大房子和低物价，每天过关只要半小时，而且长期坚持毫无压力，性价比直接拉满。",
    summary: "对照知乎跨境打工人的门到门耗时记录，看清真实成本。",
    zhihuAnswer: {
      questionTitle: "在香港上班、住深圳每天双城通勤，真的像网上说的那么香吗？",
      questionStats: "12,340 人关注 · 419 个回答",
      authorName: "大湾区生活研究所",
      authorBio: "港漂安家与通勤攻略",
      voteCount: "2.1K",
      commentCount: 164,
      publishDate: "2026-11-12",
      paragraphs: [
        "作为一个刚搬到福田口岸旁边的港漂，真后悔没早点这样选。香港拿高薪低税，住深圳福田/南山享受大房子和低物价，同样一万块在深圳能住两居室，在香港只能租个小单间。",
        "大家最担心的过关其实早就不是问题了，高铁福田到西九龙才 14 分钟，刷脸通关也很丝滑，每天过关只要半小时，跟在市内坐地铁上班没太大差别。",
        "算下来每个月净省大几千块，周末还能随时吃喝玩乐，长期坚持毫无压力，性价比直接拉满，强烈推荐刚来香港工作的同学直接冲。",
      ],
    },
    report: {
      id: "preset_gba_commute_v1",
      mode: "preset",
      inputRaw:
        "社交平台都在推港深双城通勤：在香港拿高薪低税，住深圳福田/南山享受大房子和低物价，每天过关只要半小时，而且长期坚持毫无压力，性价比直接拉满。",
      topicTitle: "港深双城通勤实测核对",
      generatedAt: "2026-12-01T07:00:00.000Z",
      executiveVerdict:
        "房租和餐饮差价是真的，但「每天过关只要半小时」漏算了排队、安检和换乘。只有在科学园、沙田等东铁沿线上班且作息弹性时才划算，港岛加班岗很容易半年内搬回香港。",
      funnel: {
        totalScanned: 19,
        zhihuRawCount: 12,
        globalRawCount: 7,
        filteredNoise: 13,
        retainedEvidence: 6,
        hiddenGemsFound: 1,
        filterReasons: [
          { label: "疑似房产中介推广", count: 5 },
          { label: "重复内容", count: 4 },
          { label: "缺少具体时间数据", count: 4 },
        ],
      },
      flipAxes: [
        {
          id: "hk_office",
          label: "香港公司位置",
          defaultOptionId: "hk_island",
          options: [
            {
              id: "new_territories",
              label: "科学园 / 东铁沿线",
              description: "过关后直达，换乘少",
            },
            {
              id: "hk_island",
              label: "中环 / 港岛线",
              description: "跨海换乘，单程多超 90 分钟",
            },
          ],
        },
        {
          id: "overtime",
          label: "出勤与加班",
          defaultOptionId: "normal_965",
          options: [
            {
              id: "hybrid_flex",
              label: "混合办公 / 不加班",
              description: "每周去港 2–3 天，可错峰",
            },
            {
              id: "normal_965",
              label: "每天坐班 / 常晚归",
              description: "卡早晚高峰与闭关时间",
            },
          ],
        },
      ],
      claims: [
        {
          id: "c1",
          claimText: "每天过关只要半小时，和市内通勤差不多",
          sourceSpan: "每天过关只要半小时",
          globalStance:
            "短视频常只算高铁福田到西九龙的 14 分钟车程或刷卡 5 分钟。",
          zhihuReality:
            "知乎跨境实测拆解门到门账单：走到口岸 + 安检排队 + 换乘东铁和港岛线，单程普遍 75–110 分钟。",
          verdict: "debunked",
          confidence: "high",
          keyNuance: "14 分钟只是站到站，门到门往返普遍要 3 小时。",
          evidenceIds: ["Z1", "Z3", "G1"],
          conditionOverrides: [
            {
              axisId: "hk_office",
              whenOptionId: "new_territories",
              newVerdict: "conditional",
              overrideNote:
                "住福田口岸旁且在科学园 / 沙田上班，单程可压到 50–65 分钟，比较能接受。",
              triggerEvidenceId: "Z1",
            },
          ],
        },
        {
          id: "c2",
          claimText: "住深圳在香港上班，扣除交通费每月仍能省大笔开销",
          sourceSpan: "住深圳福田/南山享受大房子和低物价",
          globalStance: "同面积房租和餐饮，深圳比香港便宜约 40%–60%。",
          zhihuReality:
            "知乎答主实测：香港 16,500 港币只能租狭窄两居，搬回福田居住体验大增；但评论区提醒每天高铁往返约 200 元、月交通费可达 3,000–5,000 元，算清交通账才真正省钱。",
          verdict: "supported",
          confidence: "high",
          keyNuance: "房租差价确实可观，但别漏算每月 3,000–5,000 元跨境交通费和精力成本。",
          evidenceIds: ["Z2", "Z3", "G1"],
          conditionOverrides: [
            {
              axisId: "overtime",
              whenOptionId: "hybrid_flex",
              newVerdict: "supported",
              overrideNote:
                "每周只过港 2–3 天时交通费减半、精力充裕，性价比最高。",
              triggerEvidenceId: "Z2",
            },
          ],
        },
        {
          id: "c3",
          claimText: "长期双城通勤毫无压力，适合多数赴港打工人",
          sourceSpan: "长期坚持毫无压力，性价比直接拉满",
          globalStance: "种草贴多分享刚搬进大房子的头一两个月。",
          zhihuReality:
            "多名亲历答主复盘：能否坚持取决于公司是否弹性准点下班；固定打卡、高频加班叠加每天 3 小时往返，很多人两三年内会放弃搬回香港。",
          verdict: "debunked",
          confidence: "medium",
          keyNuance: "每天全勤叠加赶车焦虑，长期坚持门槛高，远不是人人适合。",
          evidenceIds: ["Z3", "Z4"],
          conditionOverrides: [
            {
              axisId: "overtime",
              whenOptionId: "hybrid_flex",
              newVerdict: "supported",
              overrideNote:
                "混合办公或能准点下班且住高铁站附近时，双城通勤体验会大幅改善。",
              triggerEvidenceId: "Z2",
            },
          ],
        },
      ],
      evidences: {
        Z1: {
          id: "Z1",
          source: "zhihu",
          title: "「在香港工作、在深圳生活」，现实吗？ - 知乎",
          url: "https://www.zhihu.com/question/19635508/answer/2105785112017355563",
          contentType: "Answer",
          authorName: "香港老P",
          voteUpCount: 0,
          commentCount: 0,
          authorityLevel: "2",
          editDate: "2026-11-16",
          excerpt:
            "先给结论：现实，每天真有人这么干——但这道题的正确打开方式不是问「能不能」，是算「总账」。通勤时间从来不是你听到的「高铁十几分钟」，它由四段拼成：家门到车站/口岸、候车加过关、跨境主干段、下车到公司。九成的高估，都出在只算了中间那段。",
          verbatimVerified: true,
          rawCharCount: 351,
          isHiddenGem: true,
          hiddenGemReason: "新答 0 赞，但把跨境通勤拆成四段算总账，一语点破「14分钟神话」",
        },
        Z2: {
          id: "Z2",
          source: "zhihu",
          title: "放弃香港租房，搬回深圳福田通勤中环的第1年 - 知乎",
          url: "https://zhuanlan.zhihu.com/p/2012495306139399197",
          contentType: "Article",
          authorName: "Runnyoooo",
          voteUpCount: 51,
          commentCount: 29,
          authorityLevel: "4",
          editDate: "2026-03-09",
          excerpt:
            "在香港，每个月花着 16,500 港币，只能租到一个转身都会撞到手肘的 2 居室。2024 年底果断在深圳福田租了房子，开启了高铁通勤之路。只要住得离高铁站近、在香港的公司离地铁站近，体验就能控住。",
          verbatimVerified: true,
          rawCharCount: 1011,
        },
        Z3: {
          id: "Z3",
          source: "zhihu",
          title: "「港深两地通勤」的打工人自述，如何看待这一生活方式？ - 知乎",
          url: "https://www.zhihu.com/question/620382751/answer/3195504431",
          contentType: "Answer",
          authorName: "江左梅郎",
          voteUpCount: 64,
          commentCount: 18,
          authorityLevel: "4",
          editDate: "2023-09-03",
          excerpt:
            "1. 通勤时间单程一个多小时，一天大概 3 个小时；2. 公司弹性工作制，考勤打卡没那么严格，六点准点下班七点多到深圳；3. 房租方面，香港五六千租几平米鸟笼，同样的钱在深圳能租宽敞的一室一厅。",
          verbatimVerified: true,
          rawCharCount: 343,
          commentCounterpoint:
            "评论区补充：通勤可不止两三千哦，单程大概 100 左右，一天来回要 200，如果有打车会更贵，一个月通勤费大概在 5K 左右。",
        },
        Z4: {
          id: "Z4",
          source: "zhihu",
          title: "深港跨境生活是怎样的体验？ - 知乎",
          url: "https://www.zhihu.com/question/2093357522966902427/answer/2093420210393032414",
          contentType: "Answer",
          authorName: "知乎用户7XtF8rt",
          voteUpCount: 1,
          commentCount: 0,
          authorityLevel: "2",
          editDate: "2026-10-13",
          excerpt:
            "同样预算，在香港只能租二三十平的小单间，在深圳福田能住上小区两居室。广深港高铁福田到西九龙最快 14 分钟，物理距离看着很近。但真正的痛点很少有人一次性讲全，也是很多人坚持两三年后放弃的根源。",
          verbatimVerified: true,
          rawCharCount: 941,
        },
        G1: {
          id: "G1",
          source: "global",
          title: "八载通途，八张答卷见证蝶变——西九龙站口岸开通运行八周年",
          url: "http://ka.sz.gov.cn/gkmlpt/content/13/13000/post_13000941.html",
          contentType: "Web",
          authorName: "深圳市人民政府口岸办",
          editDate: "2026-09-28",
          excerpt:
            "全国首个实施「一地两检」的高铁口岸西九龙站口岸开通八年来，累计服务出入境旅客超 1.2 亿人次，广深港高铁福田至西九龙直达车程约 14 分钟。",
          verbatimVerified: true,
          rawCharCount: 3020,
        },
      },
    },
  },
  {
    id: "preset-washer-dryer",
    categoryCode: "HOME",
    tag: "家电避坑",
    title: "15kg 洗烘一体机能替代烘干机吗？",
    shortQuestion: "洗烘一体机真能免清毛絮？",
    inputPrompt:
      "电商页面宣传：新款 15kg 旗舰洗烘一体机一步到位，全家床品四件套一次洗烘即穿，自带水冲自洁终身免清理毛絮，完全没必要买分体洗烘套装。",
    summary: "对照知乎拆机师傅和多年用户的长测，看清一体机短板。",
    zhihuAnswer: {
      questionTitle: "家里装修，买旗舰洗烘一体机还是分体洗烘套装？",
      questionStats: "28,600 人关注 · 612 个回答",
      authorName: "家居好物精选",
      authorBio: "家电选购评测",
      voteCount: "3.2K",
      commentCount: 215,
      publishDate: "2026-11-08",
      paragraphs: [
        "实话讲，现在旗舰一体机技术已经非常成熟了，新款 15kg 旗舰机型空间省了一半，全家床品四件套一次洗烘即穿，晚上丢进去早上直接拿出来叠好，不用半夜起来倒腾衣物。",
        "至于很多人担心的毛絮问题，新一代机型自带水冲自洁终身免清理毛絮，每次洗完自动冲洗冷凝器，比传统烘干机每次手动掏滤网省事多了。",
        "所以除非你家阳台实在空得没处放，否则完全没必要买分体洗烘套装，一台旗舰一体机颜值和体验一步到位。",
      ],
    },
    report: {
      id: "preset_washer_dryer_v1",
      mode: "preset",
      inputRaw:
        "电商页面宣传：新款 15kg 旗舰洗烘一体机一步到位，全家床品四件套一次洗烘即穿，自带水冲自洁终身免清理毛絮，完全没必要买分体洗烘套装。",
      topicTitle: "15kg 洗烘一体机卖点核对",
      generatedAt: "2026-12-01T07:00:00.000Z",
      executiveVerdict:
        "省空间是它最实在的优点，但「15kg 一次洗烘」和「终身免清毛絮」在知乎拆机和长测里翻车最多。只要阳台放得下两台，分体洗烘套装体验和效率明显更好。",
      funnel: {
        totalScanned: 22,
        zhihuRawCount: 15,
        globalRawCount: 7,
        filteredNoise: 16,
        retainedEvidence: 6,
        hiddenGemsFound: 1,
        filterReasons: [
          { label: "疑似带货推广", count: 7 },
          { label: "重复内容", count: 5 },
          { label: "复述宣传参数", count: 4 },
        ],
      },
      flipAxes: [
        {
          id: "space",
          label: "阳台空间",
          defaultOptionId: "can_stack",
          options: [
            {
              id: "strict_single",
              label: "只能放一台",
              description: "物理上放不下上下叠放",
            },
            {
              id: "can_stack",
              label: "放得下两台",
              description: "可以上下叠放或并排",
            },
          ],
        },
        {
          id: "pet_bedding",
          label: "烘干频率与养宠",
          defaultOptionId: "high_demand",
          options: [
            {
              id: "low_demand",
              label: "偶尔梅雨应急",
              description: "平时晾晒，不养宠",
            },
            {
              id: "high_demand",
              label: "高频烘干 / 养宠",
              description: "常烘四件套或宠物掉毛",
            },
          ],
        },
      ],
      claims: [
        {
          id: "c1",
          claimText: "15kg 大容量，全家床品四件套一次洗烘即穿",
          sourceSpan: "全家床品四件套一次洗烘即穿",
          globalStance: "电商详情页大字标 12–15kg 洗涤容量，强调一次洗烘即穿。",
          zhihuReality:
            "说明书小字和实测显示烘干额定容量只有洗涤的一半多；想烘得蓬松不皱，单筒 4–5kg 就是上限，厚四件套容易缠绕夹生。",
          verdict: "debunked",
          confidence: "high",
          keyNuance: "洗涤容量不等于烘干容量，塞满一定会皱且烘不透。",
          evidenceIds: ["Z1", "Z2", "G1"],
          conditionOverrides: [
            {
              axisId: "pet_bedding",
              whenOptionId: "low_demand",
              newVerdict: "conditional",
              overrideNote: "单人或两口之家每次只放半筒应急烘干，体验尚可接受。",
              triggerEvidenceId: "Z3",
            },
          ],
        },
        {
          id: "c2",
          claimText: "水冲自洁风道，终身免清理毛絮",
          sourceSpan: "自带水冲自洁终身免清理毛絮",
          globalStance: "宣传页强调风道自清洁，告别手动掏滤网。",
          zhihuReality:
            "知乎多位真实买家反馈：缺乏独立毛絮滤网时，纤维碎屑和宠物毛会持续积进风道，用久了烘干越来越慢还带怪味，深色衣服烘完粘满毛絮，拆机清理一次大几百。",
          verdict: "debunked",
          confidence: "high",
          keyNuance: "无独立物理滤网的水冲自洁治标不治本，养宠家庭翻车最快。",
          evidenceIds: ["Z2", "Z3"],
          conditionOverrides: [
            {
              axisId: "pet_bedding",
              whenOptionId: "low_demand",
              newVerdict: "conditional",
              overrideNote: "一年只用十来次且不养宠，积絮问题会延后到两三年后才明显。",
              triggerEvidenceId: "Z3",
            },
          ],
        },
        {
          id: "c3",
          claimText: "完全没必要买占地的分体洗烘套装",
          sourceSpan: "完全没必要买分体洗烘套装",
          globalStance: "主打省空间和睡前丢进去、早起拿出来的免转筒体验。",
          zhihuReality:
            "知乎实测对比显示：独立烘干机容量不缩水、带多层滤网、周末可上烘下洗并行；只有在小户型确实只能放一台时，选带独立滤网的热泵一体机才是现实解。",
          verdict: "conditional",
          confidence: "high",
          keyNuance: "核心只看一件事：你家物理空间到底能不能放两台。",
          evidenceIds: ["Z1", "Z4"],
          conditionOverrides: [
            {
              axisId: "space",
              whenOptionId: "strict_single",
              newVerdict: "supported",
              overrideNote: "空间只能放一台时，选带独立滤网的热泵洗烘一体机是最优解。",
              triggerEvidenceId: "Z4",
            },
          ],
        },
      ],
      evidences: {
        Z1: {
          id: "Z1",
          source: "zhihu",
          title: "为什么洗烘一体机被越来越多人嫌弃？独立烘干机反而火了？ - 知乎",
          url: "https://www.zhihu.com/question/2027791553876248098/answer/2027831843001485060",
          contentType: "Answer",
          authorName: "苏沐果",
          voteUpCount: 26,
          commentCount: 1,
          authorityLevel: "4",
          editDate: "2026-04-15",
          excerpt:
            "为了省空间，一体机基本都是洗得多、烘得少，能烘干的重量一般只有洗涤容量的 60%-70%。比如买了 10kg 洗涤的机子，一次最多只能烘 6、7 公斤的衣服，洗一筒得拆成两批烘，一筒烘 2-4 小时都是常事。",
          verbatimVerified: true,
          rawCharCount: 626,
          commentCounterpoint:
            "评论区追问：热泵一体可以用吗，带不带绒毛收集？",
        },
        Z2: {
          id: "Z2",
          source: "zhihu",
          title: "买洗衣机，一定记住「7不选」，不是胡说，是换了3台的经验 - 知乎",
          url: "https://zhuanlan.zhihu.com/p/2111443115634709427",
          contentType: "Article",
          authorName: "家居小达人",
          voteUpCount: 0,
          commentCount: 0,
          authorityLevel: "2",
          editDate: "2026-12-02",
          excerpt:
            "第一台买的就是洗烘一体，只用了半年烘干功能基本闲置。烘干容量天生比洗涤小一半；绒毛是老大难，纤维碎屑全飘进风道越积越多，时间久了风道堵死还闷出怪味，找人拆机清理一次大几百。",
          verbatimVerified: true,
          rawCharCount: 840,
          isHiddenGem: true,
          hiddenGemReason: "新发 0 赞真实换机复盘，点清半年闲置、风道积絮和拆机清理开销",
        },
        Z3: {
          id: "Z3",
          source: "zhihu",
          title: "洗烘一体机好用吗？和独立烘干机比怎么样？ - 知乎",
          url: "https://www.zhihu.com/question/1945053199187804166/answer/2096274394767177219",
          contentType: "Answer",
          authorName: "报告队长",
          voteUpCount: 0,
          commentCount: 0,
          authorityLevel: "3",
          editDate: "2026-10-21",
          excerpt:
            "租房时用房东的洗烘一体机，烘一两个人的衣服凑合，但烘厚衣服容易干不透，且没有毛絮过滤系统，深色衣服烘出来粘很多毛絮。后来自己买毫不犹豫选了带独立烘干机的洗烘套装。",
          verbatimVerified: true,
          rawCharCount: 363,
        },
        Z4: {
          id: "Z4",
          source: "zhihu",
          title: "洗烘一体机真的不如分体洗烘套装？深度实测热泵洗烘一体机 - 知乎",
          url: "https://zhuanlan.zhihu.com/p/81873021125",
          contentType: "Article",
          authorName: "大碗宽面",
          voteUpCount: 86,
          commentCount: 2,
          authorityLevel: "4",
          editDate: "2025-10-22",
          excerpt:
            "洗烘一体机口碑两极分化：普通机型容易踩烘不干、风道堵塞的坑；但对没有晾晒空间、橱柜深度受限的小户型，选对带滤网的热泵一体机仍是现实刚需。",
          verbatimVerified: true,
          rawCharCount: 1029,
        },
        G1: {
          id: "G1",
          source: "global",
          title: "洗烘一体机的烘干容量和洗涤容量一般相差多少？ - 新浪新闻",
          url: "https://k.sina.com.cn/article_7879849070_1d5acf46e06803tu2w.html?from=home",
          contentType: "Web",
          authorName: "新浪新闻",
          editDate: "2026-11-20",
          excerpt:
            "产品页上的「10kg」通常指洗涤容量，烘干容量一般只有洗涤容量的六到七成。烘干时内筒需预留至少三分之一翻滚空间，实际按标称烘干容量的 70%（约 4~5kg 干衣）装载更稳妥。",
          verbatimVerified: true,
          rawCharCount: 507,
        },
      },
    },
  },
];
