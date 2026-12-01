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
          evidenceIds: ["Z1", "G1"],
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
            "扣除每月 1,500–2,600 港币跨境交通费后，净省仍可达 5,000–8,000 港币，但换来的是每月 40+ 小时路途耗时。",
          verdict: "supported",
          confidence: "high",
          keyNuance: "钱确实省下了，本质是用通勤时间换居住面积。",
          evidenceIds: ["Z2", "G1"],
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
            "多名满 1 年答主复盘：一旦加班赶不上口岸闭关，或下班精疲力竭还要过两道关，半年后搬回香港的人很多。",
          verdict: "debunked",
          confidence: "medium",
          keyNuance: "每天全勤叠加闭关焦虑，半年内弃坑比例很高。",
          evidenceIds: ["Z2", "Z3"],
          conditionOverrides: [
            {
              axisId: "overtime",
              whenOptionId: "hybrid_flex",
              newVerdict: "supported",
              overrideNote:
                "混合办公且不赶末班口岸时，双城通勤从耗精力变成真香方案。",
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
          hiddenGemReason: "逐段记了门到门分钟数，直接拆穿只算高铁车程的说法",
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
            "评论区补充：别忘了算进香港永居满七年审核时的居住连续性说明。",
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
          evidenceIds: ["Z1", "G1"],
          conditionOverrides: [
            {
              axisId: "pet_bedding",
              whenOptionId: "low_demand",
              newVerdict: "conditional",
              overrideNote: "单人或两口之家每次只放半筒应急烘干，体验尚可接受。",
              triggerEvidenceId: "Z1",
            },
          ],
        },
        {
          id: "c2",
          claimText: "水冲自洁风道，终身免清理毛絮",
          sourceSpan: "自带水冲自洁终身免清理毛絮",
          globalStance: "宣传页强调风道自清洁，告别手动掏滤网。",
          zhihuReality:
            "知乎拆机师傅实拍 1–2 年机型：没有独立物理滤网时，湿毛絮和宠物毛会糊在风道里，烘干从 2 小时拖到 4 小时还带异味。",
          verdict: "debunked",
          confidence: "high",
          keyNuance: "无独立物理滤网的水冲自洁治标不治本，养宠家庭翻车最快。",
          evidenceIds: ["Z2"],
          conditionOverrides: [
            {
              axisId: "pet_bedding",
              whenOptionId: "low_demand",
              newVerdict: "conditional",
              overrideNote: "一年只用十来次且不养宠，积絮问题会延后到两三年后才明显。",
              triggerEvidenceId: "Z2",
            },
          ],
        },
        {
          id: "c3",
          claimText: "完全没必要买占地的分体洗烘套装",
          sourceSpan: "完全没必要买分体洗烘套装",
          globalStance: "主打省空间和睡前丢进去、早起拿出来的免转筒体验。",
          zhihuReality:
            "周末连洗两筒时分体可上烘下洗并行，效率翻倍且独立热泵更蓬松护衣；只有实在放不下两台时一体机才是最优解。",
          verdict: "conditional",
          confidence: "high",
          keyNuance: "核心只看一件事：你家物理空间到底能不能放两台。",
          evidenceIds: ["Z1", "Z2"],
          conditionOverrides: [
            {
              axisId: "space",
              whenOptionId: "strict_single",
              newVerdict: "supported",
              overrideNote: "空间只能放一台时，选带独立滤网的热泵洗烘一体机是最优解。",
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
          hiddenGemReason: "维修师傅用实拍拆机记录说明风道积絮问题，直接回应了免清理毛絮的宣传",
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
