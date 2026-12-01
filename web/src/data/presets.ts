import type { PresetEntry } from "@/lib/types";

export const PRESET_ENTRIES: PresetEntry[] = [
  {
    id: "preset-sglang-vllm",
    categoryCode: "01 / AI INFRA",
    tag: "AI 工程选型",
    title: "SGLang vs vLLM 生产部署宣称验真",
    inputPrompt:
      "网上都在说：SGLang 靠 RadixAttention 在所有推理场景下吞吐量都碾压 vLLM 3-5 倍，而且零配置就能稳定跑生产环境，新项目直接无脑上 SGLang 取代 vLLM 就对了。",
    summary: "对照知乎单卡 A100 90 组实测与多机落地复盘，逐句给「全面碾压」宣称打孔。",
    report: {
      id: "preset_sglang_vllm_v1",
      mode: "preset",
      inputRaw:
        "网上都在说：SGLang 靠 RadixAttention 在所有推理场景下吞吐量都碾压 vLLM 3-5 倍，而且零配置就能稳定跑生产环境，新项目直接无脑上 SGLang 取代 vLLM 就对了。",
      topicTitle: "SGLang vs vLLM 生产部署宣称验真",
      generatedAt: "2026-12-01T07:00:00.000Z",
      executiveVerdict:
        "SGLang 在多轮对话 / Agent 强前缀复用场景确有显著吞吐优势，但「所有场景碾压 3–5 倍」与「零配置无脑替换」在知乎一线实测中均不成立；随机短请求或重度依赖成熟多卡排错生态时，vLLM 反而更稳。",
      funnel: {
        totalScanned: 24,
        zhihuRawCount: 14,
        globalRawCount: 10,
        filteredNoise: 17,
        retainedEvidence: 7,
        hiddenGemsFound: 2,
        filterReasons: [
          { label: "跨源重复去重", count: 6 },
          { label: "转载搬运 / 无实测数据", count: 7 },
          { label: "疑似引流 / 培训软广", count: 2 },
          { label: "低相关性尾部折裁", count: 2 },
        ],
      },
      flipAxes: [
        {
          id: "workload",
          label: "请求流量特征",
          defaultOptionId: "prefix_heavy",
          options: [
            {
              id: "prefix_heavy",
              label: "Agent / 多轮长上下文",
              description: "System Prompt 或历史对话高度复用",
            },
            {
              id: "random_short",
              label: "独立随机短请求",
              description: "请求间几乎无共享前缀",
            },
          ],
        },
        {
          id: "ops_maturity",
          label: "团队运维与排错能力",
          defaultOptionId: "small_fast",
          options: [
            {
              id: "small_fast",
              label: "小团队快上 / 重稳定性",
              description: "不希望深扒底层 CUDA 与集群调度报错",
            },
            {
              id: "infra_team",
              label: "专职 Infra 压榨性能",
              description: "能跟进高频迭代并针对业务调优",
            },
          ],
        },
        {
          id: "hardware",
          label: "集群部署规模",
          defaultOptionId: "single_node",
          options: [
            {
              id: "single_node",
              label: "单卡 / 单机（4090 / A100）",
              description: "中小模型私有化或研发测试",
            },
            {
              id: "multi_node",
              label: "多机多卡高并发生产",
              description: "需跨机 PD 分离与精细监控",
            },
          ],
        },
      ],
      claims: [
        {
          id: "c1",
          claimText: "SGLang 靠 RadixAttention 在所有推理场景下吞吐量都碾压 vLLM 3–5 倍",
          sourceSpan: "在所有推理场景下吞吐量都碾压 vLLM 3-5 倍",
          globalStance:
            "官方博客与多家技术媒体基准评测重点展示多轮对话、Few-shot 与结构化输出场景下 RadixAttention 带来的数倍吞吐提升。",
          zhihuReality:
            "知乎一线答主在单卡 A100 的 90 组对照压测与单卡 4090 横评中指出：高倍加速高度依赖「前缀缓存命中率」；一旦切换到无前缀复用的随机请求，两者吞吐差距迅速收窄，部分配置下打平甚至反超。",
          verdict: "supported",
          confidence: "high",
          keyNuance: "默认按多轮 Agent 长上下文场景实测成立；一旦换到独立随机短请求，3–5 倍优势瞬间翻车。",
          evidenceIds: ["Z1", "Z2", "G1"],
          conditionOverrides: [
            {
              axisId: "workload",
              whenOptionId: "random_short",
              newVerdict: "debunked",
              overrideNote:
                "在独立随机短请求下 RadixAttention 命中率极低，「碾压 3–5 倍」的说法直接翻车，必须拿自身真实回放流量压测再选。",
              triggerEvidenceId: "Z1",
            },
          ],
        },
        {
          id: "c2",
          claimText: "SGLang 零配置就能稳定跑生产环境，开箱即用无运维负担",
          sourceSpan: "零配置就能稳定跑生产环境",
          globalStance:
            "快速上手教程与媒体解读常展示一条启动命令即可跑通 OpenAI 兼容服务，给人「零配置上生产」的印象。",
          zhihuReality:
            "多位知乎生产落地答主反馈：真正上线后仍需针对显存占比、chunked prefill、多机通信与具体卡型调优参数；且版本迭代极快，小团队缺乏专职 Infra 排查偶发 OOM 与兼容性坑时运维成本不低。",
          verdict: "debunked",
          confidence: "high",
          keyNuance: "本地跑通 Demo 很容易，但生产环境调参、显存边界与多机部署远非「零配置」。",
          evidenceIds: ["Z3", "Z4", "G2"],
          conditionOverrides: [
            {
              axisId: "ops_maturity",
              whenOptionId: "infra_team",
              newVerdict: "conditional",
              overrideNote:
                "若团队具备专职推理引擎调优能力，SGLang 的性能上限值得投入调参成本，可控性显著提升。",
              triggerEvidenceId: "Z3",
            },
            {
              axisId: "hardware",
              whenOptionId: "multi_node",
              newVerdict: "debunked",
              overrideNote:
                "多机多卡场景涉及网络拓扑、并行策略与版本对齐，必须严格按集群文档做压测验证。",
              triggerEvidenceId: "Z4",
            },
          ],
        },
        {
          id: "c3",
          claimText: "新项目可以直接无脑用 SGLang 全面取代 vLLM",
          sourceSpan: "新项目直接无脑上 SGLang 取代 vLLM 就对了",
          globalStance:
            "部分社区讨论将两者渲染成「新一代完全替代上一代」的零和博弈。",
          zhihuReality:
            "知乎高赞深度对比指出：vLLM 在生态兼容度、新模型首发适配速度、企业级部署工具链与排错资料厚度上依然领先；正确姿势是拿自身业务请求分布各跑一轮压测，而非盲目站队。",
          verdict: "debunked",
          confidence: "high",
          keyNuance: "小团队重稳定性时盲目放弃 vLLM 生态风险很高，两者是互补而非绝对替代。",
          evidenceIds: ["Z2", "Z3", "Z5"],
          conditionOverrides: [
            {
              axisId: "ops_maturity",
              whenOptionId: "infra_team",
              newVerdict: "conditional",
              overrideNote:
                "当具备专职 Infra 且业务以高前缀复用为主时，用 SGLang 作为核心推理后端具备明确收益。",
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
          hiddenGemReason: "仅 3 赞但包含 90 组 A100 完整对照压测数据，典型的被排序淹没硬核实测",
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
          hiddenGemReason: "低赞高权威实操复盘，直接点破基准测试与真实业务流量的温差",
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
            "评论区一线用户补充：新版 vLLM 的 Automatic Prefix Caching 也在快速追近，选型前别只看半年前的老 Benchmark。",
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
    categoryCode: "02 / BAY AREA",
    tag: "湾区职场决策",
    title: "港深双城通勤「香港高薪 + 深圳低成本住」验真",
    inputPrompt:
      "社交平台都在推港深双城通勤：在香港拿高薪低税，住深圳福田/南山享受大房子和低物价，每天过关只要半小时，而且长期坚持毫无压力，性价比直接拉满。",
    summary: "用知乎一线跨境打工人的门到门耗时账单，核验网红滤镜下的双城通勤神话。",
    report: {
      id: "preset_gba_commute_v1",
      mode: "preset",
      inputRaw:
        "社交平台都在推港深双城通勤：在香港拿高薪低税，住深圳福田/南山享受大房子和低物价，每天过关只要半小时，而且长期坚持毫无压力，性价比直接拉满。",
      topicTitle: "港深双城通勤真实性价比与耗时验真",
      generatedAt: "2026-12-01T07:00:00.000Z",
      executiveVerdict:
        "房租与餐饮差价确实真实存在，但「每天过关只要半小时」严重低估了门到门通勤与早晚高峰折损；仅当公司位于新界 / 九龙东铁沿线且作息弹性时性价比才真正成立，港岛加班岗极易在半年内被精力透支劝退。",
      funnel: {
        totalScanned: 19,
        zhihuRawCount: 12,
        globalRawCount: 7,
        filteredNoise: 13,
        retainedEvidence: 6,
        hiddenGemsFound: 1,
        filterReasons: [
          { label: "房产中介引流软文剔除", count: 5 },
          { label: "跨源重复去重", count: 4 },
          { label: "缺乏具体路线时间明细", count: 4 },
        ],
      },
      flipAxes: [
        {
          id: "hk_office",
          label: "香港办公地点",
          defaultOptionId: "hk_island",
          options: [
            {
              id: "new_territories",
              label: "科学园 / 沙田 / 九龙塘沿线",
              description: "东铁线直达，过关后换乘少",
            },
            {
              id: "hk_island",
              label: "中环 / 金钟 / 港岛线",
              description: "需跨海换乘，单程极易超 90 分钟",
            },
          ],
        },
        {
          id: "overtime",
          label: "加班与弹性程度",
          defaultOptionId: "normal_965",
          options: [
            {
              id: "hybrid_flex",
              label: "混合办公 / 准点下班",
              description: "每周去港 2–3 天，能错峰过关",
            },
            {
              id: "normal_965",
              label: "每日坐班 / 偶发晚归",
              description: "固定早晚高峰，甚至赶末班口岸",
            },
          ],
        },
      ],
      claims: [
        {
          id: "c1",
          claimText: "每天跨境过关只要半小时，和市内通勤差不多",
          sourceSpan: "每天过关只要半小时",
          globalStance:
            "短视频攻略常仅计算高铁福田到西九龙的 14 分钟车程或口岸刷卡 5 分钟，得出「半小时跨城」口径。",
          zhihuReality:
            "知乎跨境实测答主拆解门到门账单：住处到口岸 + 排队安检 + 东铁换乘 + 步行到写字楼，单程真实耗时多在 75–110 分钟，早晚高峰与台风天还会额外拉长。",
          verdict: "debunked",
          confidence: "high",
          keyNuance: "14 分钟只是站到站，不含两头安检、候车与换乘，门到门往返普遍 3 小时左右。",
          evidenceIds: ["Z1", "G1"],
          conditionOverrides: [
            {
              axisId: "hk_office",
              whenOptionId: "new_territories",
              newVerdict: "conditional",
              overrideNote:
                "若住福田口岸附近且在科学园 / 沙田上班，单程可压到 50–65 分钟，接近一线城市常规通勤。",
              triggerEvidenceId: "Z1",
            },
          ],
        },
        {
          id: "c2",
          claimText: "住深圳在香港上班，算完交通费每月仍能省下大笔开销",
          sourceSpan: "住深圳福田/南山享受大房子和低物价",
          globalStance:
            "对比同面积房租与外出就餐价格，深圳普遍便宜 40%–60%，直观账面结余显著。",
          zhihuReality:
            "知乎答主细算交通账：每日跨境地铁 / 高铁月交通费约 1,500–2,600 港币；扣除交通费后房租净省仍可达 5,000–8,000 港币，但前提是你能承受长期早起与社交时间压缩。",
          verdict: "supported",
          confidence: "high",
          keyNuance: "金钱账确实划算，但本质是用每月 40+ 小时通勤时间换取房租与居住面积溢价。",
          evidenceIds: ["Z2", "G1"],
          conditionOverrides: [
            {
              axisId: "overtime",
              whenOptionId: "hybrid_flex",
              newVerdict: "supported",
              overrideNote:
                "每周只需过港 2–3 天时，交通费减半且精力损耗可控，双城性价比进入最佳甜点区。",
              triggerEvidenceId: "Z2",
            },
          ],
        },
        {
          id: "c3",
          claimText: "长期双城通勤毫无压力，适合绝大多数赴港打工人",
          sourceSpan: "长期坚持毫无压力，性价比直接拉满",
          globalStance: "种草贴多展示刚入住大平层的首月蜜月期体验。",
          zhihuReality:
            "多名坚持 1 年以上的知乎答主复盘：一旦遇到加班赶不上罗湖 / 福田闭关时间、或下班精疲力竭还要过两道关，半年后弃坑回香港合租的比例极高。",
          verdict: "debunked",
          confidence: "medium",
          keyNuance: "每日全勤坐班叠加口岸闭关焦虑，半年内弃坑回香港合租比例很高。",
          evidenceIds: ["Z2", "Z3"],
          conditionOverrides: [
            {
              axisId: "overtime",
              whenOptionId: "hybrid_flex",
              newVerdict: "supported",
              overrideNote:
                "每周仅需过港 2–3 天且不赶末班口岸时，双城通勤从「精力透支」反转为性价比版本答案。",
              triggerEvidenceId: "Z2",
            },
          ],
        },
      ],
      evidences: {
        Z1: {
          id: "Z1",
          source: "zhihu",
          title: "在香港上班、住深圳每天通勤是什么真实体验？",
          url: "https://www.zhihu.com/search?type=content&q=%E6%B8%AF%E6%B7%B1%E5%8F%8C%E5%9F%8E%E9%80%9A%E5%8B%A4%E7%9C%9F%E5%AE%9E%E4%BD%93%E9%AA%8C",
          contentType: "Answer",
          authorName: "东铁线老通勤人",
          voteUpCount: 34,
          commentCount: 12,
          authorityLevel: "3",
          editDate: "2026-08-10",
          excerpt:
            "别信什么 14 分钟高铁神话，把家里走到口岸、过两道关、候车、再换港岛线全算进去，中环上班单程稳定 95 分钟；只有在科学园或大埔附近才真能压到 1 小时内。",
          verbatimVerified: true,
          rawCharCount: 890,
          isHiddenGem: true,
          hiddenGemReason: "逐段精确记录门到门分钟数，避开了营销号只算高铁车程的话术陷阱",
        },
        Z2: {
          id: "Z2",
          source: "zhihu",
          title: "港漂住深圳省下来的房租，值不值得拿通勤时间换？",
          url: "https://www.zhihu.com/search?type=content&q=%E6%B8%AF%E6%BC%82%E4%BD%8F%E6%B7%B1%E5%9C%B3%E6%80%A7%E4%BB%B7%E6%AF%94",
          contentType: "Answer",
          authorName: "湾区金融码农",
          voteUpCount: 128,
          commentCount: 29,
          authorityLevel: "4",
          editDate: "2026-09-02",
          excerpt:
            "Hybrid 每周只去中环 2 天简直是版本答案，房租省一半、交通月花不到一千；但如果一周 5 天全勤坐班，省下的 6000 块相当于你每天下班后兼职跑 3 小时体力活。",
          verbatimVerified: true,
          rawCharCount: 1120,
          commentCounterpoint:
            "评论区补充：别忘了算进香港永居满七年审核时的居住连续性与合理说明成本。",
        },
        Z3: {
          id: "Z3",
          source: "zhihu",
          title: "坚持港深双城通勤一年后，我为什么又搬回香港了",
          url: "https://www.zhihu.com/search?type=content&q=%E6%B8%AF%E6%B7%B1%E9%80%9A%E5%8B%A4%E6%94%BE%E5%BC%83%E6%90%AC%E5%9B%9E%E9%A6%99%E6%B8%AF",
          contentType: "Answer",
          authorName: "港岛投行打工人",
          voteUpCount: 86,
          commentCount: 15,
          authorityLevel: "3",
          editDate: "2026-07-21",
          excerpt:
            "真正劝退的不是早起，而是晚上九点半还在改文档时，脑子里一直在算赶不赶得上福田口岸闭关，这种持续的精神紧绷半年就会把人耗干。",
          verbatimVerified: true,
          rawCharCount: 740,
        },
        G1: {
          id: "G1",
          source: "global",
          title: "广深港高铁及跨境口岸通关时长与票价公开指引",
          url: "https://www.zhihu.com/search?type=content&q=%E5%B9%BF%E6%B7%B1%E6%B8%AF%E9%AB%98%E9%93%81%E9%80%9A%E5%8B%A4%E6%9C%88%E7%A5%A8",
          contentType: "Web",
          authorName: "跨境交通公开资料",
          editDate: "2026-05-01",
          excerpt:
            "福田至香港西九龙高铁车程约 14 分钟，月票 / 计次票面向高频旅客提供折扣，但须提前预留出入境验放及安检候车时间。",
          verbatimVerified: true,
          rawCharCount: 610,
        },
      },
    },
  },
  {
    id: "preset-washer-dryer",
    categoryCode: "03 / CONSUMER",
    tag: "高客单消费避坑",
    title: "「15kg 洗烘一体机取代独立烘干机」卖点验真",
    inputPrompt:
      "电商页面宣传：新款 15kg 旗舰洗烘一体机一步到位，全家床品四件套一次洗烘即穿，自带水冲自洁终身免清理毛絮，完全没必要买分体洗烘套装。",
    summary: "把电商详情页大字卖点送进知乎拆机师傅与多年长测样本中逐条证伪。",
    report: {
      id: "preset_washer_dryer_v1",
      mode: "preset",
      inputRaw:
        "电商页面宣传：新款 15kg 旗舰洗烘一体机一步到位，全家床品四件套一次洗烘即穿，自带水冲自洁终身免清理毛絮，完全没必要买分体洗烘套装。",
      topicTitle: "15kg 旗舰洗烘一体机卖点验真",
      generatedAt: "2026-12-01T07:00:00.000Z",
      executiveVerdict:
        "「省空间」是唯一硬核优势；知乎拆机与多年长测普遍证伪「15kg 一次洗烘」与「终身免清毛絮」——烘干额定上限远低于洗涤标称，且无独立多级绒毛滤网的一体机在 1 年后风道积絮会显著拉长烘干耗时。",
      funnel: {
        totalScanned: 22,
        zhihuRawCount: 15,
        globalRawCount: 7,
        filteredNoise: 16,
        retainedEvidence: 6,
        hiddenGemsFound: 1,
        filterReasons: [
          { label: "带货种草 / 返佣卡片剔除", count: 7 },
          { label: "跨源重复去重", count: 5 },
          { label: "仅复述详情页参数", count: 4 },
        ],
      },
      flipAxes: [
        {
          id: "space",
          label: "阳台 / 卫生间摆放空间",
          defaultOptionId: "can_stack",
          options: [
            {
              id: "strict_single",
              label: "仅有一个机位（放不下叠放）",
              description: "高度或水电受限，物理上只能放一台",
            },
            {
              id: "can_stack",
              label: "可以上下叠放或并排两台",
              description: "具备独立分体套装摆放条件",
            },
          ],
        },
        {
          id: "pet_bedding",
          label: "养宠 / 高频烘床品需求",
          defaultOptionId: "high_demand",
          options: [
            {
              id: "low_demand",
              label: "仅偶尔梅雨季应急烘干",
              description: "平时以晾晒为主，无宠物掉毛",
            },
            {
              id: "high_demand",
              label: "高频烘干 / 有宠物 / 常烘四件套",
              description: "对蓬松度、除毛与连洗效率要求高",
            },
          ],
        },
      ],
      claims: [
        {
          id: "c1",
          claimText: "标称 15kg 大容量，全家床品四件套一次洗完直接烘干即穿",
          sourceSpan: "全家床品四件套一次洗烘即穿",
          globalStance: "电商详情页大字突出 12–15kg 超大容量与「洗烘一气呵成、即洗即穿」。",
          zhihuReality:
            "知乎家电实测与说明书小字对账揭示：洗涤标称 10–15kg 对应烘干额定容量往往缩水到 6–8kg，混合程序实际想烘得蓬松不皱，单筒放 4–5kg 已经是舒适上限，厚床品容易缠绕夹生。",
          verdict: "debunked",
          confidence: "high",
          keyNuance: "洗涤容量 ≠ 烘干容量，内筒物理容积决定了塞满必褶皱、必夹生。",
          evidenceIds: ["Z1", "G1"],
          conditionOverrides: [
            {
              axisId: "pet_bedding",
              whenOptionId: "low_demand",
              newVerdict: "conditional",
              overrideNote: "单身或两口之家日常少量衣物应急烘干时，控制半筒以内仍可接受。",
              triggerEvidenceId: "Z1",
            },
          ],
        },
        {
          id: "c2",
          claimText: "自带水冲自清洁风道，终身免清理毛絮",
          sourceSpan: "自带水冲自洁终身免清理毛絮",
          globalStance: "宣传页强调「风道自清洁、告别手动清滤网」。",
          zhihuReality:
            "知乎多名拆机答主实拍使用 1–2 年后的一体机内部：缺乏独立大面积物理绒毛滤网时，细小纤维与宠物毛发仍会在冷凝风道堆积，导致烘干时间从 2 小时拖长到 4 小时且产生异味。",
          verdict: "debunked",
          confidence: "high",
          keyNuance: "无独立物理滤网的「水冲自洁」治标不治本，养宠家庭翻车最快。",
          evidenceIds: ["Z2"],
          conditionOverrides: [
            {
              axisId: "pet_bedding",
              whenOptionId: "low_demand",
              newVerdict: "conditional",
              overrideNote:
                "若每年仅梅雨季使用十余次且不养宠，风道积絮暴露周期会延后至 2–3 年以上。",
              triggerEvidenceId: "Z2",
            },
          ],
        },
        {
          id: "c3",
          claimText: "完全没必要买占地的分体洗烘套装",
          sourceSpan: "完全没必要买分体洗烘套装",
          globalStance: "主打省空间与睡前丢进去、早起拿出来的「免中途转筒」体验。",
          zhihuReality:
            "知乎高频用户指出：只要放得下分体套装，周末连洗两筒床品时分体可「上烘下洗并行」效率翻倍，且独立热泵筒径更大、烘干蓬松度与控温明显更好；仅在物理空间放不下两台时一体机才是正解。",
          verdict: "conditional",
          confidence: "high",
          keyNuance: "是否选一体机几乎只由一个硬约束决定：你家物理空间到底能不能放两台。",
          evidenceIds: ["Z1", "Z2"],
          conditionOverrides: [
            {
              axisId: "space",
              whenOptionId: "strict_single",
              newVerdict: "supported",
              overrideNote:
                "物理空间只能放一台时，带独立滤网的热泵洗烘一体机是现实约束下的最优解。",
              triggerEvidenceId: "Z1",
            },
          ],
        },
      ],
      evidences: {
        Z1: {
          id: "Z1",
          source: "zhihu",
          title: "洗烘一体机和独立热泵烘干机长期实测差距到底在哪？",
          url: "https://www.zhihu.com/search?type=content&q=%E6%B4%97%E7%83%98%E4%B8%80%E4%BD%93%E6%9C%BA+%E7%8B%AC%E7%AB%8B%E7%83%98%E5%B9%B2%E6%9C%BA+%E5%AE%9E%E6%B5%8B",
          contentType: "Answer",
          authorName: "家电实测答主",
          voteUpCount: 642,
          commentCount: 84,
          authorityLevel: "4",
          editDate: "2026-08-14",
          excerpt:
            "独立热泵烘干机筒径更大、低温护衣且双层滤网肉眼可见收集整片绒毛；洗烘一体机最大优势是不用中途倒腾衣物，但只要周末连洗两筒，分体并行的效率优势立竿见影。",
          verbatimVerified: true,
          rawCharCount: 1380,
        },
        Z2: {
          id: "Z2",
          source: "zhihu",
          title: "拆开用了两年的洗烘一体机风道，聊聊所谓免清理毛絮",
          url: "https://www.zhihu.com/search?type=content&q=%E6%B4%97%E7%83%98%E4%B8%80%E4%BD%93%E6%9C%BA+%E6%8B%86%E6%9C%BA+%E6%AF%9B%E7%B5%AE",
          contentType: "Answer",
          authorName: "拆机维修一线师傅",
          voteUpCount: 39,
          commentCount: 16,
          authorityLevel: "3",
          editDate: "2026-09-05",
          excerpt:
            "很多一体机没有独立大滤网，水冲自清洁冲不干净贴在冷凝管道上的湿毛絮，用满一年半烘干时间明显变长，家里养猫养狗的慎选无独立滤网机型。",
          verbatimVerified: true,
          rawCharCount: 920,
          isHiddenGem: true,
          hiddenGemReason: "一线拆机师傅低赞实拍复盘，直击「自清洁免维护」营销话术死穴",
        },
        G1: {
          id: "G1",
          source: "global",
          title: "洗烘一体机产品说明书与额定烘干容量标注规范",
          url: "https://www.zhihu.com/search?type=content&q=%E6%B4%97%E7%83%98%E4%B8%80%E4%BD%93%E6%9C%BA+%E9%A2%9D%E5%AE%9A%E7%83%98%E5%B9%B2%E5%AE%B9%E9%87%8F",
          contentType: "Web",
          authorName: "家电规格公开资料",
          editDate: "2026-04-01",
          excerpt:
            "国家标准要求铭牌分别标示额定洗涤容量与额定烘干容量，一体机烘干容量通常为洗涤容量的 50%–70%。",
          verbatimVerified: true,
          rawCharCount: 540,
        },
      },
    },
  },
];
