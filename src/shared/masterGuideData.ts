import type {
  MasterBattlefield,
  MasterDomain,
  MasterUnit,
  MasterUnitProgress,
} from './types';

function makeUnit(
  domainId: string,
  battlefield: MasterBattlefield,
  code: string,
  title: string,
  priority: 'P0' | 'P1',
  heatLabel: string,
  companies: string[],
  masterQuestion: string,
  backbone: Array<[string, string]>,
  questions: Array<[string, string[]]>
): MasterUnit {
  const unitId = `${domainId}__${code.replace(/\./g, '_')}`;
  return {
    id: unitId,
    code,
    domainId,
    battlefield,
    title,
    priority,
    heatLabel,
    companies,
    masterQuestion,
    backbone: backbone.map(([t, detail]) => ({ title: t, detail })),
    questions: questions.map(([text, comps], idx) => ({
      id: `${unitId}__q${idx + 1}`,
      text,
      companies: comps,
    })),
  };
}

export const MASTER_GUIDE_DOMAINS: MasterDomain[] = [
  // ==================== PART A: 后端与 Java 核心工程 ====================
  {
    id: 'mysql',
    battlefield: 'backend',
    index: 1,
    title: 'MySQL 与数据库',
    subtitle: 'B+ 树索引、慢 SQL 治理、事务 MVCC 与 InnoDB 锁机制',
    linkedRecordDomains: ['MySQL与数据库'],
    baselineCount: 188,
    priority: 'P0',
    units: [
      makeUnit(
        'mysql',
        'backend',
        '1.1',
        'InnoDB 索引底层数据结构（B+ 树、聚簇索引与回表）',
        'P0',
        '极高频',
        ['字节跳动', '美团', '小红书', '得物', '蚂蚁集团', '百度', '水滴', '绿盟'],
        '为什么 InnoDB 坚持用 B+ 树组织聚簇索引和二级索引，而不用红黑树、B 树、哈希表或跳表？一条 SELECT * FROM user WHERE name = "张三" 命中二级索引后到底发生了什么？',
        [
          ['磁盘 I/O 是本质瓶颈', 'InnoDB 按 16KB 页（Page）读写磁盘；索引树高直接决定随机磁盘 I/O 次数。'],
          ['对比排除 4 种结构', '红黑树是二叉树千万行树高 20+ 层；B 树非叶节点存数据行导致单页扇出小且范围扫描需回溯；Hash 不支持范围查询和排序；跳表磁盘页局部性差、随机跳写放大高；B+ 树非叶仅存键与页指针，3 层即可存 2000 万+ 行，叶子双向链表天然适合范围扫描。'],
          ['聚簇索引、二级索引与回表', '聚簇索引（主键 B+ 树）叶子存完整行数据，故表必须建趋势递增主键防页分裂；二级索引叶子只存索引列 + 主键 ID，查非索引列需再查聚簇索引即回表。'],
          ['减少回表两大武器', '覆盖索引（查询字段全在二级索引中，EXPLAIN 现 Using index）；索引下推 ICP（引擎层提前按二级索引其余条件过滤，减少无效回表）。'],
          ['索引写入代价', '每增一个二级索引都占磁盘与 Buffer Pool，且 INSERT / DELETE 及修改索引列的 UPDATE 都要维护 B+ 树结构与页分裂。'],
        ],
        [
          ['为什么 InnoDB 选 B+ 树而不是 B 树、红黑树、Hash 或跳表？', ['字节跳动', '蚂蚁集团', '百度', '绿盟']],
          ['主键和索引都是 bigint，按默认 16KB 页大小，3 层 B+ 树大概能存多少数据？', ['得物']],
          ['聚簇索引、二级索引、覆盖索引、回表、索引下推分别是什么、有何区别？', ['虎牙', '水滴', '字节跳动']],
          ['为什么 MySQL 表必须建主键？给每个字段都加索引为什么反而变慢？', ['小红书', 'CVTE']],
          ['SELECT * WHERE name = "张三" 有索引时底层完整读取流程是怎样的？', ['水滴']],
        ]
      ),
      makeUnit(
        'mysql',
        'backend',
        '1.2',
        '联合索引、索引失效与慢 SQL 治理全链路',
        'P0',
        '极高频',
        ['字节跳动', '小红书', '得物', '美团', '腾讯', '携程', '哔哩哔哩', '安恒信息'],
        '线上一个查询接口突然变慢（甚至 EXPLAIN 显示走了索引依然很慢），怎么从慢日志、EXPLAIN、联合索引最左匹配、回表/深分页到分库分表做系统排查与优化？',
        [
          ['排查四步链路', '监控/慢查询日志定位 SQL → EXPLAIN 看 type（const/ref/range 优，警惕 index/ALL）、key、rows、Extra（警惕 Using filesort/temporary）→ 查锁等待与 Buffer Pool 命中率。'],
          ['联合索引排序与最左匹配', '联合索引 (a, b, c) 先按 a 排再按 b、c；设计原则为等值列在前、高区分度在前、范围列在后（范围后索引列失效；WHERE c=? AND b=? AND a=? 优化器会自动重排命中）。'],
          ['6 大高频索引失效场景', '违背最左前缀；索引列做函数/运算（如 CAST）；隐式类型转换（varchar 传 int 会触发转换失效，int 传字符串通常转数字不失效）；前导 %；OR 含无索引列；区分度极低优化器弃用。'],
          ['走了索引依然很慢的 4 个深层原因', '① 大量回表；② 深分页 LIMIT 1000000,20（改游标分页 WHERE id > last_id 或延迟关联）；③ RR 下长事务导致 Undo 版本链过长（主键查也慢）；④ N+1 循环查询或锁等待。'],
          ['大数据表与分库分表', '不盲背固定行数，看 B+ 树层高、Buffer Pool 命中率与写入/DDL 锁痛点；顺序：SQL/索引优化 → 冷热归档/分区 → 读写分离 → 垂直分库/水平分表（选高基数、贴合高频查询的 Sharding Key）。'],
        ],
        [
          ['联合索引 (a,b,c) 的设计顺序、最左匹配、WHERE c AND b AND a 及范围列影响？', ['安恒信息', '世纪鲲鹏', '迅雷', '腾讯']],
          ['int 字段传字符串、varchar 传数字、CAST 函数分别会不会索引失效，原理是什么？', ['得物', '字节跳动']],
          ['慢 SQL 完整排查步骤与 EXPLAIN 重点字段（ALL/index/ref 含义）？', ['小红书', '哔哩哔哩', '字节跳动', '海柔创新']],
          ['EXPLAIN 显示走了索引（甚至 RR 主键查询）但依然很慢，有哪些原因？', ['绿盟', 'Momenta']],
          ['深分页、N+1 查询、5~6 张大表 JOIN 分别怎么优化？ON 与 WHERE 区别？', ['字节跳动', '经纬恒润', '药明生物']],
          ['什么时候需要分库分表（别只背固定行数），分片键怎么选？', ['携程', '百度', '工业富联']],
        ]
      ),
      makeUnit(
        'mysql',
        'backend',
        '1.3',
        '事务 ACID、三大日志（Undo/Redo/Binlog）与 MVCC 原理',
        'P0',
        '极高频',
        ['字节跳动', '美团', '快手', '百度', '虎牙', '小米', '哔哩哔哩', '携程', 'Momenta'],
        'MySQL 如何靠 Undo Log、Redo Log、Binlog 以及 MVCC（隐藏列 + ReadView），同时保证事务 ACID、宕机不丢数据、以及 RC 与 RR 两种隔离级别的并发快照读？',
        [
          ['ACID 与三日志分工', 'Undo Log（逻辑反向日志）保原子性回滚 + 组成 MVCC 版本链；Redo Log（InnoDB 物理页修改日志，WAL 顺序写盘）保崩溃持久性；Binlog（Server 层逻辑日志）做主从复制与归档；Redo 与 Binlog 靠两阶段提交（2PC）保一致。'],
          ['MVCC 底层三件套', '行记录隐藏列 trx_id（最后修改事务 ID）+ roll_pointer（指向 Undo 旧版本链）+ ReadView（m_ids 活跃事务集、min_trx_id、max_trx_id、creator_trx_id）。'],
          ['可见性判断逻辑', 'trx_id == creator_trx_id（自己改的，故同事务先 INSERT 再 SELECT 提交前一定可见）或 < min_trx_id 可见；>= max_trx_id 或在 m_ids 中则不可见，顺 roll_pointer 沿版本链回溯。'],
          ['RC vs RR 的核心差异', 'RC（读已提交，PostgreSQL 默认）每次 SELECT 都重新生成 ReadView；RR（可重复读，MySQL 默认）仅在事务首次快照读时生成并全程复用同一个 ReadView。'],
          ['主从复制链路', '主库写 Binlog → 从库 IO 线程拉取写入 Relay Log → 从库 SQL 线程重放（存在主从延迟，强一致读走主库）。'],
        ],
        [
          ['事务 ACID、四种隔离级别（RU/RC/RR/Serializable）及对应解决的并发问题？', ['字节跳动', '小米', '快手', '百度']],
          ['MVCC 依赖哪三个组件？RC 与 RR 的 ReadView 生成时机有何区别？', ['字节跳动', 'Momenta', '虎牙']],
          ['同一事务内先 INSERT/UPDATE 再 SELECT，COMMIT 前能读到最新数据吗？', ['小红书', '水滴']],
          ['Redo Log、Undo Log、Binlog 分别负责什么？崩溃后怎么保证已提交数据不丢失？', ['携程', '字节跳动', '白龙马云行']],
          ['MySQL 默认隔离级别 vs PostgreSQL 默认隔离级别？线上为何常用 RC？', ['字节跳动', '浪潮信息']],
          ['MySQL 主从复制机制是如何实现的？', ['虎牙']],
        ]
      ),
      makeUnit(
        'mysql',
        'backend',
        '1.4',
        'InnoDB 锁机制、幻读真相与死锁处理',
        'P0',
        '高频',
        ['百度', '字节跳动', '美团', '得物', '汽车之家', '杰克科技'],
        'InnoDB 默认的 RR 隔离级别到底能不能彻底解决幻读？记录锁、间隙锁（Gap Lock）、临键锁（Next-Key Lock）如何工作，为什么会退化成表锁或引发死锁？',
        [
          ['快照读 vs 当前读', '普通 SELECT 是快照读（走 MVCC，不加锁）；SELECT ... FOR UPDATE、UPDATE、DELETE、INSERT 是当前读（读最新已提交数据并加锁）。'],
          ['RR 解决幻读的真相', '纯快照读靠复用 ReadView 不幻读；纯当前读靠 Next-Key Lock（Record Lock + Gap Lock 锁记录和区间）防新行插入；但若同事务先快照读 → 别人插入提交 → 自己 UPDATE 把新行 trx_id 改成自己 → 再快照读，依然会出现幻读。'],
          ['表锁退化与 RC 锁差异', 'InnoDB 行锁加在索引记录上，WHERE 无索引或索引失效全表扫会锁住全表记录；RC 隔离级别无 Gap Lock，并发度更高、死锁更少。'],
          ['死锁与纯 MySQL 防超卖', '死锁多因相反顺序拿锁或 Gap Lock 冲突，通过固定加锁顺序、拆小事务、补索引与死锁检测治理；纯 MySQL 防超卖用 FOR UPDATE 或原子更新 UPDATE sku SET stock = stock - 1 WHERE id = ? AND stock >= 1（乐观锁高并发冲突率高）。'],
        ],
        [
          ['RR 下还会出现幻读吗？快照读和当前读分别怎么防幻读？', ['百度', '汽车之家', '海柔创新', '得物']],
          ['行锁、表锁、间隙锁、临键锁区别？RC 隔离级别下加什么锁？', ['字节跳动', '美团']],
          ['什么情况下会发生死锁？怎么排查和处理？', ['杰克科技', '未知公司']],
          ['不使用 Redis，纯 MySQL 怎么防超卖？乐观锁原理及不足是什么？', ['得物', '小红书']],
        ]
      ),
    ],
  },
  {
    id: 'redis',
    battlefield: 'backend',
    index: 2,
    title: 'Redis 与多级缓存',
    subtitle: '高性能原理、ZSet 跳表、穿透击穿雪崩、DB 一致性与分布式锁',
    linkedRecordDomains: ['Redis与缓存'],
    baselineCount: 143,
    priority: 'P0',
    units: [
      makeUnit(
        'redis',
        'backend',
        '2.1',
        'Redis 高性能本质、核心结构与 ZSet 跳表排行榜',
        'P0',
        '高频',
        ['字节跳动', '携程', '百度', 'Shopee', '欢乐互娱', '虎牙', 'CVTE'],
        '为什么 Redis 命令执行是单线程还能跑到 10w QPS？如果用 Redis ZSet 实现千万级竞拍/热榜（同分按时间排），底层哈希表 + 跳表是如何配合的，内存满或过期了怎么淘汰？',
        [
          ['快在 4 个核心点', '纯内存纳秒级访问（相对 Caffeine 本地缓存多一次网络 RTT 但换来集群共享）；单线程执行命令免锁竞争与上下文切换；epoll I/O 多路复用（6.0+ 引入多线程处理网络 I/O 读写）；紧凑底层结构（SDS、listpack、跳表）。'],
          ['ZSet 双结构协作', '同时维护 Dict 哈希表（O(1) 查 member→score）与 SkipList 跳表（多层索引链表，平均 O(logN) 范围查与插删，前向指针带 span 跨度累加即可 O(logN) 算 ZRANK 排名）。'],
          ['同分按时间排序 Score 设计', '把 score 编码为 主分数 × 偏移量 + (MAX_TS - ts)，注意 IEEE 754 double 有效精度 53 位（约 15~16 位十进制）防截断。'],
          ['过期删除与内存淘汰', '过期用惰性删除 + 定期随机抽样；内存达 maxmemory 触发 8 种淘汰策略（常用 allkeys-lru、volatile-lru、allkeys-lfu）。'],
        ],
        [
          ['Redis 为什么这么快？线程模型与网络模型是什么？本地 Caffeine 和 Redis 怎么选？', ['Shopee', '欢乐互娱', '小红书']],
          ['ZSet 底层为什么同时用哈希和跳表？跳表怎么定位排名？同分按时间怎么设计 score？', ['携程', '字节跳动', 'CVTE', '百度']],
          ['Redis 过期删除策略与内存淘汰策略有哪些？', ['虎牙']],
        ]
      ),
      makeUnit(
        'redis',
        'backend',
        '2.2',
        '缓存三大异常（穿透/击穿/雪崩）与热 Key / 大 Key 治理',
        'P0',
        '极高频',
        ['字节跳动', '美团', '哔哩哔哩', '得物', '携程', '快手', '百度', '360', '虎牙'],
        '缓存穿透、击穿、雪崩、热 Key、大 Key 分别是怎么把线上系统打垮的？从接入层、本地缓存、布隆过滤器到 Redis 集群怎么分层防住？',
        [
          ['穿透（查不存在数据直穿 DB）', '参数合法校验 + 布隆过滤器（位数组 + k 个哈希：某位为 0 一定不存在，全 1 可能哈希碰撞误判）+ 缓存空值配短 TTL。'],
          ['击穿（单热点过期瞬时打穿 DB）', '互斥锁（SETNX 只放 1 线程回源，其余短暂等待重试）或逻辑过期（永不过期、异步单线程刷新，其他线程先读旧值）。'],
          ['雪崩（批量过期或整机宕机）', '过期时间加随机抖动 + 版本切换后台预热 + Caffeine 本地二级缓存兜底 + 限流熔断 + 哨兵/集群高可用。'],
          ['热 Key 治理', '实时热 Key 探测 → 接入 Caffeine 本地二级缓存扛 90% 读流量 + Key 加随机后缀打散到集群多分片。'],
          ['大 Key 治理', '单 String > 10KB 或 ZSet/Hash 元素过万（如会话全塞一个 Key）会阻塞单线程与打满带宽 → 拆子 Key、压缩存储、删除用 UNLINK 异步释放、扫描用 SCAN。'],
        ],
        [
          ['缓存穿透、击穿、雪崩的区别与各自解决方案？', ['得物', '哔哩哔哩', '美团', '快手', '水滴']],
          ['布隆过滤器原理？为什么说“没有一定没有，有不一定有”？', ['美团', '携程', '水滴']],
          ['热 Key 和大 Key 会造成什么后果？ZSet 大 Key、会话存 Redis 变大怎么拆？', ['哔哩哔哩', '百度', '阿里巴巴', '360', '虎牙']],
          ['新版本切换导致缓存大面积未命中，怎么防回源风暴？', ['字节跳动']],
        ]
      ),
      makeUnit(
        'redis',
        'backend',
        '2.3',
        'DB 与缓存（含本地二级缓存）数据一致性全解',
        'P0',
        '极高频',
        ['百度', '字节跳动', '美团', '金山', '得物', '阿里巴巴', '携程', '小红书', 'Momenta'],
        '为什么推荐「先更新 DB，再删除缓存（Cache-Aside）」而不是先删缓存或更新缓存？即便这样，在并发读写或删除失败时依然会脏读，再加上 Caffeine 本地缓存后怎么保证最终一致？',
        [
          ['为什么不直接更新缓存', '写多读少时浪费算力，且并发写 A/B 易出现 DB 顺序 A→B 而缓存顺序 B→A 的永久脏数据。'],
          ['为什么不先删缓存再更 DB', '删缓存瞬间读请求回源拿到旧值回填，写请求随后提交新值，脏数据时间窗极大（延迟双删仅缓解，延迟难精准估算）。'],
          ['先更 DB 再删缓存的极端并发脏读推演', '前提缓存刚失效 → 读线程查 DB 拿旧值未回填 → 写线程更新 DB 并删缓存 → 读线程回填旧值（概率极低，因 DB 写通常远慢于缓存读回填）。'],
          ['删缓存失败与同步延迟兜底', '发 MQ 重试或订阅 MySQL Binlog（Canal）异步删缓存解耦业务 + TTL 最终兜底；同步延迟敏感读走主库或带版本号校验。'],
          ['Caffeine + Redis 二级缓存失效传播', 'DB 更新 → 删 Redis → 通过 Redis Pub/Sub 或 MQ 广播通知集群各节点失效本地缓存 + 本地短 TTL 兜底。'],
        ],
        [
          ['为什么先更新 DB 再删缓存？并发下什么精确时序会导致脏数据？怎么解？', ['百度', 'Momenta', '小红书']],
          ['写完 DB 后删缓存失败怎么办？延迟双删怎么做、有什么局限？', ['美团', '金山', '字节跳动', '携程']],
          ['MySQL 库存变更同步到 Redis，第三方同步组件有延迟导致不一致怎么办？', ['阿里巴巴']],
          ['引入 Caffeine 本地缓存后，二级缓存一致性和失效传播怎么设计？', ['金山', '携程']],
        ]
      ),
      makeUnit(
        'redis',
        'backend',
        '2.4',
        'Redis 分布式锁、Lua 原子性与高可用持久化',
        'P0',
        '极高频',
        ['得物', '快手', '字节跳动', '百度', '小红书', '金山', '水滴', '迅雷'],
        '如何用 Redis + Lua 设计一个生产级分布式锁（防死锁、防误删、可重入、自动续期、主从切换丢锁兜底）？Redis 宕机重启靠 RDB / AOF 混合持久化与主从哨兵怎么保数据？',
        [
          ['加解锁原子性与防误删', '加锁必须单条 SET key uuid NX PX ttl（分两步会死锁）；解锁用 Lua 先校验 GET == uuid 再 DEL 防误删。注意：Redis Lua 原子执行但不支持中途失败回滚！'],
          ['续期与可重入', 'Redisson Watchdog（不传 leaseTime 默认 30s，每 10s 自动续期；自研用后台守护线程+身份比对）；可重入用 Hash 存 threadId → 重入次数。'],
          ['主从切换丢锁兜底', '主节点加锁未同步到从节点就宕机，从升主后锁丢失 → 强金融/防超卖场景必须配合 DB 唯一索引 / 乐观锁状态机 / Fencing Token 做最终兜底。'],
          ['RDB / AOF 与混合持久化', 'RDB 靠 bgsave fork + OS 写时复制（COW），恢复快但丢间隔数据；AOF 追加写命令（everysec 最多丢 1s）需重写；4.0+ 采用 RDB+AOF 混合持久化。'],
          ['高可用架构', '主从复制 + Sentinel 哨兵自动故障转移 + Cluster 16384 哈希槽分片。'],
        ],
        [
          ['Redis 只有单实例时为什么也要分布式锁？（锁的是多台应用服务器进程！）', ['快手']],
          ['抢锁和设过期为何不能分两条命令？Lua 执行中途失败会回滚吗？', ['字节跳动', '小红书', '迅雷']],
          ['锁过期业务未完怎么办？不用 Redisson Watchdog 怎么自研续期？递归如何可重入？', ['得物', '百度', '快手']],
          ['Redis 主从切换导致锁丢失、原主重启降级怎么处理？Redis 宕机怎么办？', ['快手', '字节跳动', '水滴']],
          ['RDB fork + COW 原理、AOF 与混合持久化、主从同步、一致性哈希？', ['金山', '欢乐互娱', 'CVTE', '小红书']],
        ]
      ),
    ],
  },
  {
    id: 'juc',
    battlefield: 'backend',
    index: 3,
    title: 'JUC 并发编程',
    subtitle: '线程池源码与调优、JMM/volatile/CAS/锁升级、ThreadLocal 与 TTL',
    linkedRecordDomains: ['JUC并发编程'],
    baselineCount: 98,
    priority: 'P0',
    units: [
      makeUnit(
        'juc',
        'backend',
        '3.1',
        '线程池核心原理、参数调优与异步编排',
        'P0',
        '极高频',
        ['得物', '小红书', '快手', '百度', '汇川技术', '携程', 'TP-LINK联洲', 'CVTE'],
        '从源码视角讲清一个任务提交进 ThreadPoolExecutor 的完整流程：7 大参数、4 种拒绝策略在 CPU / IO / 大模型调用场景怎么配？上线后看哪些指标，JDK21 虚拟线程会取代线程池吗？',
        [
          ['任务提交 4 步流转', '< corePoolSize 直接建核心线程（即使有空闲线程也先建满）→ 入 workQueue（故无界队列时 max 无意义）→ 队列满且 < max 建非核心线程 → 拒绝策略；prestartAllCoreThreads 预热，allowCoreThreadTimeOut(true) 允许核心线程超时回收。'],
          ['拒绝策略与数据不丢', 'AbortPolicy 抛异常（不影响其他正在运行线程）；CallerRunsPolicy 交调用者执行（高并发会反压阻塞主线程）；保数据不丢需自定义策略落库/发 MQ 补偿。'],
          ['参数估算、隔离与监控', '禁 Executors 防 OOM；CPU 密集 N+1，IO/大模型调用按 N*(1+WT/ST) 结合下游限流压测调优并做业务线程池隔离；上线盯活跃线程数、队列堆积、任务等待耗时与拒绝数。'],
          ['异步回传与 JDK21 虚拟线程', 'submit() 封装 FutureTask 靠 LockSupport 唤醒，多任务编排用 CompletableFuture；JDK21 虚拟线程用户态 M:N 调度、IO 阻塞自动卸载，无需池化复用线程，改用 Semaphore 控并发。'],
        ],
        [
          ['线程池 7 参数、完整提交源码流程、无界队列时 max 还有意义吗、核心线程能否回收？', ['小红书', '得物', 'TP-LINK联洲', 'CVTE']],
          ['4 种拒绝策略、抛出异常影响其他任务吗、CallerRunsPolicy 风险、数据不能丢怎么办？', ['得物', '汇川技术', '科大讯飞']],
          ['CPU/IO/异步调大模型线程池参数怎么设？线程池占用高但 CPU 低怎么优化？上线盯哪些指标？', ['小红书', '卓望通信', '携程', '快手']],
          ['JDK21 虚拟线程原理，用了还需要线程池吗？CompletableFuture 异常处理？', ['爱学习', '亿迅科技']],
        ]
      ),
      makeUnit(
        'juc',
        'backend',
        '3.2',
        'JMM、volatile、CAS 乐观锁与锁机制（synchronized / ReentrantLock / CHM）',
        'P0',
        '高频',
        ['百度', '得物', '携程', '安恒信息', '卓望通信', '美团', '汇川技术'],
        '多线程并发修改共享变量时，如何利用 JMM、volatile、CAS 无锁自旋、synchronized 锁升级、ReentrantLock（AQS）以及 ConcurrentHashMap 平衡并发安全与吞吐量？',
        [
          ['JMM 与 volatile', '线程读写先过工作内存再刷主存；volatile 靠 CPU 内存屏障保可见性与有序性（禁重排，如 DCL 单例），但不保复合操作原子性（如库存扣减）。'],
          ['CAS 与高并发计数', 'CAS 靠 CPU 原子指令实现无锁更新；三大痛点：自旋耗 CPU、ABA 问题（点赞/取消用 AtomicStampedReference 版本号解）、仅保单变量；高并发热点计数用 LongAdder 分段累加。'],
          ['synchronized 锁升级 vs ReentrantLock', 'synchronized 靠对象头 Mark Word 动态升级（无锁→偏向→轻量级 CAS→重量级 OS Mutex）；ReentrantLock 基于 AQS（state + CLH 队列），支持可中断、超时、公平/非公平与多 Condition。'],
          ['ConcurrentHashMap 与 COW', 'CHM 1.7 分段锁 → 1.8 改 CAS 空桶 + synchronized 锁桶头；get 无锁靠节点 val/next 的 volatile 可见性；扩容遇 ForwardingNode 多线程协作迁移；读极多写极少用 CopyOnWrite。'],
        ],
        [
          ['JMM 工作内存与主存、volatile 怎么保证可见性与有序性，为何不保库存扣减原子性？', ['卓望通信', '杭州翔基云创']],
          ['CAS 原理、点赞/取消场景下的 ABA 问题、1000 线程并发累加如何超越 CAS（LongAdder）？', ['百度', '得物', '美团']],
          ['synchronized 锁升级过程；synchronized vs ReentrantLock；公平 vs 非公平锁差异？', ['得物', '百度', '创蓝云智']],
          ['ConcurrentHashMap 1.7 vs 1.8、get 为什么不加锁、锁粒度与协作扩容机制？', ['安恒信息', '携程', '药明生物']],
        ]
      ),
      makeUnit(
        'juc',
        'backend',
        '3.3',
        'ThreadLocal 原理、内存泄漏与异步线程池透传（TTL）',
        'P0',
        '极高频',
        ['得物', '携程', '快手', '药明生物', '科大讯飞', '实在智能'],
        '为什么 ThreadLocalMap 的 Entry Key 要设计成弱引用？既然用了弱引用，为什么在线程池中依然会导致内存泄漏和用户信息串用，跨异步线程怎么安全透传？',
        [
          ['归属结构', '每个 Thread 持有一个 ThreadLocalMap，Key 为 ThreadLocal 实例，Value 为线程隔离对象（用户信息、TraceId、数据库连接）。'],
          ['弱引用与内存泄漏全链路', '若 Key 为强引用则 ThreadLocal 永不回收；改弱引用后 GC 回收 Key 但 Value 仍强引用，产生 key=null 僵尸 Entry——线程池核心线程常驻不死，持续累积引发 OOM 且复用线程造成脏上下文串用。'],
          ['根治规范', '使用完务必在 finally 块显式调用 remove()。'],
          ['跨异步线程池透传', 'InheritableThreadLocal 仅在 new Thread 时拷贝、线程池复用失效 → 用阿里 TransmittableThreadLocal (TTL) 包装任务（提交 Capture → 执行前 Replay → 执行后 Restore 防串用），或显式传参。'],
        ],
        [
          ['ThreadLocal 底层原理？Key 为什么用弱引用？为什么依然内存泄漏？怎么解决？', ['携程', '得物', '科大讯飞', '药明生物']],
          ['异步线程池里为什么拿不到主线程用户信息？除了 TTL 还有什么透传方案？如何防串用？', ['得物', '快手', '杭州翔基云创']],
        ]
      ),
    ],
  },
  {
    id: 'java-core',
    battlefield: 'backend',
    index: 4,
    title: 'Java 基础与集合',
    subtitle: 'HashMap 源码全解、不可变性、泛型擦除、反射与设计模式',
    linkedRecordDomains: ['Java基础与集合'],
    baselineCount: 74,
    priority: 'P1',
    units: [
      makeUnit(
        'java-core',
        'backend',
        '4.1',
        'HashMap 源码全解与集合体系选型',
        'P1',
        '极高频',
        ['字节跳动', '携程', '百度', '水滴', '高新兴科技集团', '药明生物', '华为'],
        '把 HashMap 的一次 put(k, v)、哈希计算、冲突处理、树化退化与扩容迁移完整讲一遍：为什么数组容量必须是 2 的幂、负载因子是 0.75、树化用红黑树而不用 B+ 树？',
        [
          ['1.7 vs 1.8 结构演进', '1.7 数组+链表（头插，并发扩容成环死循环）→ 1.8 数组+链表（尾插）+红黑树（防哈希碰撞退化为 O(N)）。'],
          ['哈希扰动与 2 的幂取模', 'h ^ (h >>> 16) 混入高位降冲突；(n - 1) & hash 用位运算替代取模，前提是容量 n 必须为 2 的幂。'],
          ['树化、退化与负载因子', '链表 >= 8 且数组 >= 64 才树化（泊松分布极低概率；数组小先扩容）；<= 6 退化防抖动；内存指针直接跳转无需为磁盘页设计的 B+ 树；0.75 平衡空间与碰撞率。'],
          ['1.8 扩容免重算哈希', '判断 e.hash & oldCap 新增 bit：0 留原位，1 移至 oldIndex + oldCap。'],
          ['其他容器与契约', 'ArrayList（数组 O(1) 随机读）vs LinkedList（缓存局部性差）；用 ArrayDeque 替代老旧 Stack；重写 equals 必重写 hashCode。'],
        ],
        [
          ['HashMap 底层结构、put 流程、1.7 vs 1.8 区别、树化退化条件、扩容迁移、为什么不用 B+ 树？', ['携程', '字节跳动', '百度', '水滴', '高新兴科技集团']],
          ['并发环境下 HashMap 会出什么问题？怎么选线程安全集合？', ['安恒信息', '海柔创新', '实在智能']],
          ['equals 和 hashCode 关系？ArrayList vs LinkedList？为何推荐 Deque 替代 Stack？', ['高新兴科技集团', 'TP-LINK联洲']],
        ]
      ),
      makeUnit(
        'java-core',
        'backend',
        '4.2',
        'Java 语言机制（String 不可变、泛型擦除、反射与设计模式）',
        'P1',
        '中高频',
        ['携程', '得物', '字节跳动', '兴业数金', '正泰集团', 'CVTE'],
        'Java 中为什么 String 不可变、Integer == 在 -128~127 之外翻车、泛型擦除为什么运行期拿不到类型参数，以及反射和常用设计模式在工程上怎么用？',
        [
          ['String 不可变四收益', 'final 类 + private final byte[]：保障安全（URL/类加载路径不可篡改）、缓存 hashCode 适合做 Key、字符串常量池复用、天然线程安全；拼接用 StringBuilder/StringBuffer。'],
          ['值传递与包装类缓存', 'Java 永远只有值传递（对象传的是引用副本）；Integer/Long 缓存 -128~127，超范围 == 为 false，比值统一用 equals。'],
          ['泛型擦除与局限', '编译期校验类型、字节码擦除为 Object/上界（兼容老版本）→ 运行期无法 new T() 或 instanceof List<String>，框架靠匿名子类 TypeReference 读泛型签名。'],
          ['反射与工程设计模式', '反射慢在安全校验、装箱及阻碍 JIT 内联；高频设计模式：策略+工厂消多分支、代理（AOP/RPC）、责任链（审批/拦截器）、模板方法、DCL 单例。'],
        ],
        [
          ['String 为什么不可变？String/StringBuilder/StringBuffer 区别？', ['携程', '正泰集团']],
          ['泛型的作用、泛型擦除机制及其劣势？', ['得物']],
          ['Java 值传递、接口 vs 抽象类（含 default 方法）、重写 vs 重载、Integer/Long 的 == 与 equals？', ['携程', '兴业数金', '字节跳动', '迅雷']],
          ['反射本质及为什么比直接 new 慢？项目里用过哪些体现工程思维的设计模式？', ['小红书', 'CVTE', '杭州翔基云创']],
        ]
      ),
    ],
  },
  {
    id: 'spring',
    battlefield: 'backend',
    index: 5,
    title: 'Spring、微服务与鉴权',
    subtitle: 'Bean 生命周期、自动装配、AOP 与事务失效、Nacos/RPC 与 JWT',
    linkedRecordDomains: ['Spring与微服务'],
    baselineCount: 67,
    priority: 'P1',
    units: [
      makeUnit(
        'spring',
        'backend',
        '5.1',
        'Spring IoC、Bean 生命周期与 Spring Boot 自动装配',
        'P1',
        '高频',
        ['Shopee', '腾讯', '携程', '得物', '华银数科', '创蓝云智'],
        '从 Spring Boot 启动到 HTTP 请求进入 Controller：自动装配如何加载 Bean、Bean 生命周期有哪些扩展点可改属性，以及一个请求是如何路由分发到对应业务方法的？',
        [
          ['Bean 生命周期 4 阶段', '实例化 → 属性填充（三级缓存提前暴露 ObjectFactory 解 Setter/Field 单例循环依赖，构造器循环依赖无解）→ 初始化（Aware → BeanPostProcessor.before → @PostConstruct/InitializingBean → after【AOP 代理在此生成，也是 getBean 前改属性的扩展点】）→ 销毁。'],
          ['Spring Boot 自动装配', '@SpringBootApplication = @SpringBootConfiguration + @ComponentScan + @EnableAutoConfiguration → 读 AutoConfiguration.imports → 按 @ConditionalOnClass/MissingBean 条件装配。'],
          ['HTTP 请求路由全链路', 'Tomcat 接连接 → Filter → DispatcherServlet → HandlerMapping 匹配路由 → Interceptor → HandlerAdapter（参数解析/@Valid 校验）→ Controller/Service/Mapper → @RestControllerAdvice 全局异常处理 → 序列化写回。'],
        ],
        [
          ['Spring Bean 生命周期？想在 getBean 前修改属性用哪个扩展点？', ['创蓝云智', '高新兴科技集团', '携程']],
          ['Spring Boot 自动装配原理？@SpringBootApplication 包含哪三个注解？', ['Shopee', '华银数科', '杭州翔基云创']],
          ['一个 HTTP 请求进入 Spring Boot 到路由至业务代码的完整流程？如何自研通用路由分发？', ['腾讯', '中科星图亿水信息技术有限公司']],
        ]
      ),
      makeUnit(
        'spring',
        'backend',
        '5.2',
        'Spring AOP 动态代理与 @Transactional 事务失效全解',
        'P0',
        '极高频',
        ['得物', '字节跳动', '小红书', '浪潮信息', '杭州翔基云创'],
        'Spring AOP 底层 JDK 动态代理与 CGLIB 怎么选？为什么同一个类里 A 调 B 会导致 @Transactional、@Cacheable、自定义限流注解全部失效，还有哪些常见事务失效场景？',
        [
          ['JDK 动态代理 vs CGLIB', 'JDK 代理要求实现接口，基于 Proxy + InvocationHandler；CGLIB 用 ASM 生成子类重写方法（不能代理 final 类/方法，Spring Boot 2+ 默认 CGLIB）。'],
          ['同类自调用失效本质', '增强逻辑在代理对象外层；类内 this.b() 直接调原始对象绕过了代理！解法：拆分 Service 或自注入/AopContext（注意自注入在特殊构造/代理场景可能触发循环依赖）。'],
          ['@Transactional 7 大失效坑', '非 public 方法；同类自调用；异常被 catch 吞掉；抛出受检异常未配 rollbackFor=Exception.class；引擎非 InnoDB；与 @Async 同用（新线程拿不到原 ThreadLocal 里的数据库连接）；传播属性配错。'],
          ['事务传播与 MyBatis 占位符', '传播常用 REQUIRED / REQUIRES_NEW / NESTED；MyBatis # 为预编译防 SQL 注入，$ 为字符串拼接仅用于动态表名/排序且须白名单。'],
        ],
        [
          ['JDK 动态代理 vs CGLIB 区别？同类里 A 调加了 @Cacheable/@Transactional/自定义限流注解的 B 为何失效？怎么修？自注入何时循环依赖？', ['得物', '字节跳动', '小红书']],
          ['Spring 事务失效场景有哪些？@Async 和 @Transactional 同用会失效吗？', ['小红书', '杭州翔基云创', '浪潮信息']],
          ['MyBatis 占位符 # 和 $ 的区别及 $ 的应用场景？', ['经纬恒润']],
        ]
      ),
      makeUnit(
        'spring',
        'backend',
        '5.3',
        '微服务治理（网关 / 注册中心 / RPC）与 JWT 鉴权',
        'P1',
        '中高频',
        ['阿里巴巴', '汇川技术', '中科星图亿水信息技术有限公司', '度小满', '水滴'],
        '微服务体系下，网关、JWT 鉴权、Nacos 注册发现与 OpenFeign/RPC 如何协同工作？如何防 JWT 被篡改、防多网卡注册错误 IP、以及应对下游调用失败？',
        [
          ['API 网关职责', '统一路由、鉴权、限流熔断、灰度分流、日志 Trace 注入。'],
          ['JWT 原理与防篡改', 'Header.Payload.Signature 三段 Base64Url 编码（非加密，Payload 勿放敏感密码）；靠服务端私钥重算 HMAC/RSA 签名验真，改一字节即验签失败；主动吊销需短 Token + Refresh Token / 黑名单。'],
          ['注册中心与多网卡', 'Provider 须按网卡过滤规则上报真实可达内网 IP（严禁上报 0.0.0.0）；Nacos 临时实例偏 AP 心跳保活、配置偏 CP；Consumer 订阅缓存+负载均衡+白名单权限管控。'],
          ['OpenFeign / RPC 容错', '合理超时 + 幂等接口才重试 + Sentinel 熔断降级防雪崩。'],
        ],
        [
          ['网关最主要的功能是什么？微服务如何拆分？', ['度小满', '中科星图亿水信息技术有限公司']],
          ['JWT 流程与校验？对方自己改 payload 怎么防御？', ['汇川技术', '字节跳动']],
          ['Nacos 作用与 CAP 取舍？多网卡/监听 0.0.0.0 上报哪个 IP？OpenFeign 失败怎么兜底？', ['阿里巴巴', '中科星图亿水信息技术有限公司', '水滴']],
        ]
      ),
    ],
  },
  {
    id: 'jvm',
    battlefield: 'backend',
    index: 6,
    title: 'JVM 虚拟机与线上排障',
    subtitle: '运行时内存、分代 GC（G1 / ZGC）、CPU 飙高 / OOM / Crash SOP',
    linkedRecordDomains: ['JVM虚拟机'],
    baselineCount: 43,
    priority: 'P1',
    units: [
      makeUnit(
        'jvm',
        'backend',
        '6.1',
        'JVM 内存结构、类加载与分代 GC（G1 / ZGC）',
        'P1',
        '高频',
        ['腾讯', '得物', '携程', '快手', '小红书', '哔哩哔哩', '华为'],
        'JVM 运行时内存如何划分共享与独占区？为什么年轻代和老年代要设计不同的垃圾回收算法，G1 和 ZGC 又是怎样把 STW 停顿压低的？',
        [
          ['线程共享 vs 线程独占', '共享：堆（实例/数组，GC 主战场）+ 元空间 Metaspace（类元数据，本地内存）；独占：虚拟机栈（递归过深 StackOverflowError）+ 本地方法栈 + 程序计数器。'],
          ['分代假说与算法差异', 'GC Roots 可达性分析；年轻代 98% 朝生夕死用标记-复制（Eden + 2 Survivor 高效无碎片）；老年代存活率高用标记-清除/整理省空间。'],
          ['G1 与 ZGC 演进', 'G1 将堆划为等大 Region + RSet 记跨区引用，按 MaxGCPauseMillis 目标优先回收垃圾最多区域；ZGC 靠染色指针 + 读屏障实现并发对象转移，亚毫秒 STW 不随堆膨胀。'],
          ['Full GC 触发条件', '老年代满、大对象直进老年代、元空间满、晋升担保失败、System.gc()。'],
        ],
        [
          ['JVM 内存分区（线程共享 vs 独占）？String str = new String("hello") 内存分布？', ['字节跳动', '正泰集团', '杭州翔基云创']],
          ['新生代和老年代回收算法为何不同？G1 与 ZGC 核心原理？', ['得物', '携程', '白龙马云行', '虎牙']],
          ['哪些情况触发 Full GC？G1 停顿变长怎么调优？', ['杭州翔基云创', '卓望通信']],
        ]
      ),
      makeUnit(
        'jvm',
        'backend',
        '6.2',
        '线上 CPU 飙高、频繁 GC、OOM 与 Crash 排障 SOP',
        'P0',
        '极高频',
        ['美团', '小红书', '腾讯', '华为', '汇川技术', 'TP-LINK联洲', '九方智投'],
        '线上 Java 服务突发 CPU 100%、频繁 Full GC、OOM 或进程无声 Crash 退出，请给出完整的命令行排查链路与根治验证方案？',
        [
          ['CPU 飙高 4 条命令', 'top 找 PID → top -Hp <pid> 找高 CPU 线程 TID → printf "%x\\n" <tid> 转 16 进制 → jstack <pid> | grep -A 30 <hex>（看业务死循环/正则回溯或 GC 线程）。'],
          ['频繁 Full GC / OOM', 'jstat -gcutil <pid> 1000 看 Old 趋势（降不下来=泄漏）→ jmap -dump 或预设 -XX:+HeapDumpOnOutOfMemoryError → MAT/Arthas 查支配树定位泄漏源（静态集合、未清理 ThreadLocal、大对象缓存）。'],
          ['进程突然无声退出（Crash）', '① 查 hs_err_pid.log（JVM/JNI 崩溃）；② 查 dmesg -T | grep -i -E "killed|oom"（最常见：容器超限被 Linux OOM Killer 直接 kill -9）。'],
          ['修复验证闭环', '灰度发布对照 GC 频次、P99 延迟、堆曲线与压测稳定性。'],
        ],
        [
          ['CPU 占满 99% 怎么定位到具体线程和代码？', ['美团', '小红书', '汇川技术']],
          ['频繁 Full GC、OOM、栈溢出怎么排查治理？', ['腾讯', 'TP-LINK联洲', '快手', '水滴']],
          ['Java 应用运行中突然异常退出（Crash）怎么定位？', ['华为']],
        ]
      ),
    ],
  },
  {
    id: 'os-linux',
    battlefield: 'backend',
    index: 7,
    title: '操作系统、Linux 与容器化',
    subtitle: '进程/线程/协程（Go GMP / Python GIL）、虚拟内存、Docker/K8s 与 Linux 命令',
    linkedRecordDomains: ['操作系统与Linux'],
    baselineCount: 59,
    priority: 'P1',
    units: [
      makeUnit(
        'os-linux',
        'backend',
        '7.1',
        '进程、线程、协程、上下文切换与虚拟内存',
        'P1',
        '高频',
        ['腾讯', '字节跳动', '虎牙', '得物', '水滴', '平安科技', 'CVTE'],
        '进程、线程、协程（含 Go GMP 与 Python EventLoop+GIL）底层本质区别在哪？为什么线程开太多反而变慢，虚拟内存又解决了什么问题？',
        [
          ['三者本质区别', '进程是资源分配最小单位（独立地址空间/页表）；线程是 CPU 调度最小单位（共享堆/FD、独享栈）；协程是用户态轻量调度无需陷入内核态。'],
          ['线程过多的 3 重代价', '频繁内核态上下文切换破坏 CPU L1/L2 缓存局部性；每线程 ~1MB 栈内存消耗；锁竞争加剧。'],
          ['跨语言并发对比（AI 全栈必考）', 'Python 受 GIL 限制单时刻仅一线程跑字节码，IO 密集用 asyncio 单线程协程（FastAPI/ASGI），CPU 密集必须多进程；Go GMP 将轻量 G（2KB）M:N 映射到内核线程 M，靠 P 本地队列与 Work Stealing 扛十万协程。'],
          ['虚拟内存与 IPC', 'MMU 页表+分页实现进程隔离与按需缺页加载；IPC 含管道/共享内存(最快)/Socket（后端连 MySQL 走 TCP 或 Unix Socket）。'],
        ],
        [
          ['进程、线程、协程区别？上下文切换底层成本？为什么线程太多会变慢？', ['腾讯', '虎牙', 'CVTE', '水滴']],
          ['Python GIL 与 asyncio 事件循环？为什么 CPU 密集必须多进程？WSGI vs ASGI？', ['平安科技', '蚂蚁集团', '浪潮信息']],
          ['Go GMP 模型？M 是内核态还是用户态？为什么 Go 能开海量协程而 Java 传统线程不行？', ['得物', '字节跳动']],
          ['虚拟内存与物理内存、分页分段？后端服务和 MySQL 是怎么通信的？', ['虎牙', '快手', '四方继保']],
        ]
      ),
      makeUnit(
        'os-linux',
        'backend',
        '7.2',
        'Docker / K8s 容器隔离与 Linux 排障命令',
        'P1',
        '中高频',
        ['工业富联', '九方智投', '长鑫存储', '卓望通信', '快手'],
        'Docker 和沙箱底层靠什么实现资源与视图隔离，为什么和虚拟机不同？生产级为什么还要上 K8s，以及日常 Linux 排障最关键的命令有哪些？',
        [
          ['Docker 底层三件套', '共享宿主机内核秒级启动，靠 Linux Namespace（隔离 PID/Net/Mount 视图）+ Cgroups（限制 CPU/内存配额）+ OverlayFS 镜像分层；Agent 代码沙箱同样基于容器/微虚拟机隔离。'],
          ['为什么需要 K8s 与 Pod', '解决多机编排、宕机自愈、滚动发布、服务发现与弹性扩缩容；Pod 是最小调度单元（同 Pod 容器共享网络与存储卷）。'],
          ['高频 Linux/Docker 必会命令', 'tail -n 200 -f 看实时日志；grep -c "error" 统计行数；jps/ps -ef 找 PID；curl -i 测接口；scp/rsync 跨机传文件；docker exec -it 进容器；docker cp 拷文件。'],
        ],
        [
          ['Docker 与虚拟机本质区别？Docker/沙盒底层隔离原理？为什么需要 K8s 和 Pod？', ['工业富联', '九方智投', '萌力无限']],
          ['Linux 查最新 200 行日志、统计 error 行数、查 PID、跨机拷文件、判断接口正常？', ['快手', '卓望通信', '杭州翔基云创']],
        ]
      ),
    ],
  },
  {
    id: 'network',
    battlefield: 'backend',
    index: 8,
    title: '计算机网络与流式通信协议',
    subtitle: 'URL 全链路、TCP/TLS/HTTP3、安全防护与 AI 流式 SSE vs WebSocket',
    linkedRecordDomains: ['计算机网络'],
    baselineCount: 56,
    priority: 'P1',
    units: [
      makeUnit(
        'network',
        'backend',
        '8.1',
        '输入 URL 到渲染全链路（DNS / TCP / TLS / HTTP / 安全）',
        'P1',
        '极高频',
        ['字节跳动', 'Shopee', '金山', '作业帮', '迅雷', '虎牙'],
        '浏览器输入一个 HTTPS 网址回车到页面展示，完整经历了哪几层协议交互？TCP 如何保可靠与防拥塞、HTTPS 如何防中间人攻击，全链路每个环节怎么优化性能？',
        [
          ['全链路 6 步与优化', 'DNS 解析（缓存/HTTPDNS）→ TCP 三次握手（同步 ISN、确认收发能力）→ TLS 握手（CA 证书链防中间人 + 非对称换密钥 + 对称传数据）→ HTTP（1.1 Keep-Alive / 2.0 多路复用 / 3.0 基于 UDP 的 QUIC 0-RTT 消队头阻塞）→ Nginx 反向代理 → 强缓存/协商缓存（ETag）与渲染（100 张图用 HTTP/2 + CDN + 懒加载 + WebP）。'],
          ['TCP 可靠传输与拥塞控制', '可靠靠序列号+ACK+超时重传+滑动窗口；拥塞控制：慢启动 → 拥塞避免 → 快重传 → 快恢复；四次挥手主动方等 TIME_WAIT（2MSL）保最后 ACK 到达与旧包消逝。'],
          ['Web 安全必答', 'XSS（注入恶意脚本 → 转义 + HttpOnly + CSP）；CSRF（借 Cookie 跨站伪造 → SameSite + CSRF Token）。'],
        ],
        [
          ['浏览器输入 HTTPS URL 到页面显示全流程及逐层优化方案？', ['字节跳动', 'Shopee', '金山', '作业帮']],
          ['TCP 三次握手、四次挥手、TIME_WAIT、拥塞控制机制？', ['字节跳动', '汇川技术', '虎牙', '迅雷', '四方继保']],
          ['TCP vs UDP？为何实时场景用 UDP，如何实现可靠 UDP / HTTP 3.0？', ['CVTE', '迅雷']],
          ['HTTP vs HTTPS、TLS 握手与中间人攻击防范？协商缓存 ETag？XSS/CSRF？', ['金山', '字节跳动', '作业帮']],
        ]
      ),
      makeUnit(
        'network',
        'backend',
        '8.2',
        'AI 流式通信核心对比（SSE vs WebSocket）',
        'P0',
        '极高频',
        ['字节跳动', '绿盟', '水滴', '汽车之家', '阿里巴巴', '大疆'],
        '为什么 AI 大模型流式吐字普遍选择 SSE（Server-Sent Events）而不是 WebSocket？流式对话中途用户刷新页面、断网或主动点取消，服务端和前端怎么优雅处理？',
        [
          ['核心机制对比', 'SSE 基于纯 HTTP（text/event-stream）、服务端单向推文本、天然兼容现有网关/鉴权/代理、原生支持自动重连与 Last-Event-ID；WebSocket 需 Upgrade 切独立全双工协议、支持二进制，适合语音打断/直播竞拍。'],
          ['AI 场景选型', '文本流式问答 90% 选 SSE；实时全双工语音插话打断或强双向互动选 WebSocket。'],
          ['断连刷新与取消治理', '后台异步任务与连接解耦，生成 chunk 实时落 Redis Stream/DB，刷新凭 taskId + Last-Event-ID 续拉；取消靠 AbortSignal 级联中止 LLM 流；显式发 done 事件并监听连接关闭防前端卡死“生成中”。'],
        ],
        [
          ['为什么 AI 流式输出普遍用 SSE 不用 WebSocket？除了单双向还有什么区别？', ['绿盟', '字节跳动', '汽车之家', '高新兴科技集团']],
          ['流式输出推了一半客户端断连/刷新浏览器会怎样，已生成的半截结果怎么续传？', ['大疆', '水滴']],
          ['流式连接提前结束后界面仍显示“生成中”怎么排查？取消信号怎么传给模型层？', ['美团']],
        ]
      ),
    ],
  },
  {
    id: 'mq',
    battlefield: 'backend',
    index: 9,
    title: '消息队列与中间件',
    subtitle: 'MQ 选型、不丢/不重/有序、RocketMQ 事务消息与积压治理',
    linkedRecordDomains: ['消息队列与中间件'],
    baselineCount: 38,
    priority: 'P1',
    units: [
      makeUnit(
        'mq',
        'backend',
        '9.1',
        'MQ 三大核心（不丢/不重/有序）、事务消息与积压治理',
        'P1',
        '高频',
        ['小红书', '字节跳动', '美团', '阿里巴巴', '得物', '小米', '哔哩哔哩'],
        'Kafka / RocketMQ / RabbitMQ 怎么选？如何端到端保证消息「不丢、不重、有序」，以及线上突发千万级消息积压或 Rebalance 时如何排查止血？',
        [
          ['选型定位', 'Kafka 高吞吐适合日志事件流；RocketMQ 原生支持事务消息与延迟消息适合电商金融；RabbitMQ 路由灵活低延迟；Outbox 表无新组件但轮询压库，Binlog 监听无侵入适合同步缓存/ES。'],
          ['不丢三端闭环', '生产端 acks=all + 回调重试；Broker 多副本 + min.insync.replicas；消费端务必等业务落库后再手动 ACK/Commit Offset。'],
          ['不重（幂等）与 Rebalance', '消费超时触发 Kafka Rebalance 会导致未提交 Offset 的消息重复投递 → 下游靠唯一消息 ID + DB 唯一索引 / Redis 去重表 / 状态机保幂等。'],
          ['有序、事务消息与积压急救', '有序：同业务 Key（如 orderId）哈希进同一 Partition + 单线程顺序消费；RocketMQ 事务消息靠 Half Message + 本地事务 + Broker 反查；积压先查消费慢 SQL/下游超时，应急临时多分区转发扩容并行消化。'],
        ],
        [
          ['Kafka vs RabbitMQ vs RocketMQ 异同与选型？为何不直接用 MySQL Outbox 表？', ['美的', '哔哩哔哩', '成都知达科技']],
          ['如何保证消息不丢、不重、有序？Kafka Key/Value 怎么设计？Rebalance 为何导致重复消费？', ['小红书', '字节跳动', '美团', '阿里巴巴', '得物']],
          ['RocketMQ 事务消息 Half Message 与回查原理？Binlog 监听 vs 发 MQ 怎么选？', ['小红书', '水滴', '科大讯飞']],
          ['线上消息积压怎么排查和处理？延迟消息失去业务时效怎么兜底？', ['字节跳动', '得物', '小米', '哔哩哔哩']],
        ]
      ),
    ],
  },
  {
    id: 'distributed',
    battlefield: 'backend',
    index: 10,
    title: '分布式与高并发基础',
    subtitle: '全链路幂等、雪花分布式 ID、限流算法、Raft 共识与压测',
    linkedRecordDomains: ['分布式与高并发基础'],
    baselineCount: 35,
    priority: 'P1',
    units: [
      makeUnit(
        'distributed',
        'backend',
        '10.1',
        '高并发四大基石（幂等、分布式 ID、限流、共识与压测）',
        'P1',
        '高频',
        ['阿里巴巴', '字节跳动', '小红书', '得物', '工业富联'],
        '面对大促 3 倍突发流量或高并发写接口（下单、支付回调、AI 任务创建），如何用「限流削峰 + 分布式 ID + 全链路幂等 + 压测摸底」守住系统底线？',
        [
          ['全链路幂等 4 斧', '表单/AI 任务创建用前置防重 Token；支付回调/订单用 DB 唯一索引 + 状态机 CAS 更新；MQ 消费用去重流水表或跨实例 Redis 去重窗（窗口 > 最大重试周期）。'],
          ['雪花算法分布式 ID', '64bit = 1 符号 + 41 毫秒时间戳 + 10 机器位 + 12 序列号；集群内仅保趋势递增不保严格全局递增；时钟回拨靠短自旋/换 WorkerId 或 Leaf 号段模式解决。'],
          ['限流算法选型', '令牌桶允许适度突发适合电商导购/API 网关；漏桶匀速整形保护脆弱下游；滑动窗口消除固定窗口临界双倍毛刺。'],
          ['Raft 共识与压测闭环', 'Raft 靠 Term + 随机超时选主 + 过半日志复制保一致；压测按线上模型梯度加压，紧盯 RT/QPS/CPU/GC/慢 SQL/线程池/Redis 找拐点扩容。'],
        ],
        [
          ['什么是接口幂等？AI 任务创建、支付回调、MQ 消费三类场景分别怎么做幂等？', ['小红书', '未知公司']],
          ['分布式 ID 方案？雪花算法在集群环境下能保证严格递增吗？', ['阿里巴巴', '成都知达科技']],
          ['令牌桶 vs 漏桶区别，电商导购 Agent 适合哪种？Raft 算法原理？', ['字节跳动', '阿里巴巴', '小红书']],
          ['系统压测完整流程？大促 QPS 翻三倍系统最先崩哪里？', ['得物', '京东', '工业富联']],
        ]
      ),
    ],
  },

  // ==================== PART B: AI Agent 与大模型应用工程 ====================
  {
    id: 'agent-arch',
    battlefield: 'agent',
    index: 11,
    title: 'Agent 核心架构与编排',
    subtitle: 'Agent Loop、Harness 执行壳、Multi-Agent 协同、LangGraph 与 HITL',
    linkedRecordDomains: ['Agent核心架构与编排'],
    baselineCount: 194,
    priority: 'P0',
    units: [
      makeUnit(
        'agent-arch',
        'agent',
        '11.1',
        'Agent Loop 底层原理、执行范式与 Workflow 边界',
        'P0',
        '全库 Top 1',
        ['字节跳动', '阿里巴巴', '京东', '美团', '百度', '小红书', '米哈游', '蚂蚁集团', '华为'],
        '如果不用任何框架，手写一个生产可用的 Agent Loop 内部到底怎么跑？Workflow、ReAct、Plan-and-Execute 该怎么选型，什么场景下应该直接劝退不要用 Agent？',
        [
          ['Agent 本质', '单次 LLM 调用无状态；Agent 靠外层 Loop（Thought → Action → Observation）把历史消息与工具反馈持续回填，才拥有跨轮状态感与执行能力。'],
          ['手写 Agent Loop 5 步', '组装 messages + tools → 调 LLM → 解析返回：若 tool_calls 非空（即使同时带 text 或结束标志，也必须先执行工具并把 role=tool 结果追加回 messages 继续循环）→ 无工具调用且输出合法才退出。'],
          ['防死循环 5 道硬门禁', 'max_steps 步数上限、Token/耗时预算上限、工具名+参数哈希重复调用拦截、无进展停滞检测、超限强制降级总结或转人工。'],
          ['范式选型与劝退铁律', '流程固定/合规严/低延迟选 Workflow；探索路径动态选 ReAct；长程多步选 Plan-and-Execute + 动态 Replan；纯精确计算/规则 CRUD 直接写代码，劝退 Agent！'],
          ['框架与语言选型', '原型生态用 Python，高并发企业微服务集成用 Java；简单链路自研 Loop 最可控，复杂状态图/断点续跑/HITL 选 LangGraph / EINO / AgentScope。'],
        ],
        [
          ['手写一个基础 Agent Loop 怎么设计输入、状态传递、工具执行与退出条件？tool_calls 非空但带文本/完成标记怎么处理？', ['字节跳动', '米哈游', '百度', 'Shopee']],
          ['除了最大步数外，怎么防止 Agent Loop 死循环和空转？', ['字节跳动', '蚂蚁集团', '小红书', '阿里巴巴']],
          ['Workflow、ReAct、Plan-and-Execute、Reflection 差异与选型？什么情况下劝退使用 Agent？', ['京东', '阿里巴巴', '美团', '字节跳动', '蚂蚁集团']],
          ['自研 Loop vs LangGraph/Claude Agent SDK 怎么选？Java vs Python 写 Agent 优劣？', ['顺丰', '米哈游', '阿里巴巴', '卓尔摄影']],
        ]
      ),
      makeUnit(
        'agent-arch',
        'agent',
        '11.2',
        'Agent Harness（执行壳）与 Coding Agent 端到端架构',
        'P0',
        '2026 爆款',
        ['字节跳动', '华为', '小红书', '长鑫存储', '网易', '滴滴', '小天才', 'Shopee'],
        '基座模型已经越来越强，为什么 Claude Code / Codex 这类产品依然要重度打磨「Agent Harness」？用户输入 Prompt 按下回车后，一个 Coding Agent 的完整执行链路是什么？',
        [
          ['什么是 Harness', '模型只是无状态大脑，Harness 是包裹在模型外层的确定性工程执行环境（上下文组装器、工具/沙箱 Runtime、状态持久化、权限门禁、验证反馈闭环、流式与中断控制）。'],
          ['为什么模型再强仍需 Harness', '模型天然缺 5 样东西：跨轮持久化状态、受控环境权限、有界上下文治理、确定性验证器（编译/单测/Lint）以及安全与成本硬边界。软约束（Prompt/CLAUDE.md/Skill）靠模型自觉，硬约束（沙箱/Schema/Hook/CI）由代码 100% 强制执行。'],
          ['Coding Agent 端到端链路', '加载项目规范（CLAUDE.md/目录树）→ Prefix-Cache 友好组装 → 只读工具探索隐性约束（grep/read）→ 规划与 Patch 编辑 → 跑编译+单测/Lint 获取环境真实反馈并自修复 → 流式输出 Diff 与 Checkpoint 落盘。'],
          ['对话式 AI vs Coding Agent', '前者偏单轮文本生成，后者是长程多工具循环 + 持续变更外部真实环境 + 依赖确定性验证反馈环自纠偏。'],
        ],
        [
          ['什么是 Agent Harness？模型已经很强了为什么还要做 Harness？软约束与硬约束分别怎么实现？', ['字节跳动', '华为', '科大讯飞', '小天才']],
          ['画出 Coding Agent 架构图，讲清用户按下回车到屏幕输出完整经历了哪些步骤？', ['小红书', '网易', '长鑫存储']],
          ['对话式 AI（豆包）和编码式 AI（Cursor/Claude Code）从研发视角本质区别在哪？', ['水滴']],
        ]
      ),
      makeUnit(
        'agent-arch',
        'agent',
        '11.3',
        'Multi-Agent 协同模式、路由纠偏与冲突仲裁',
        'P0',
        '极高频',
        ['字节跳动', '长鑫存储', '小红书', '蚂蚁集团', '美团', '京东', '大疆', '小米', '哔哩哔哩'],
        '单 Agent 配多个 Skill 也能并行调工具，到底什么时候必须拆成 Multi-Agent？协调者（Supervisor）、流水线、DAG 并行、SubAgent 怎么通信，路由分错或结论打架怎么仲裁？',
        [
          ['拆分 vs 合并依据', '必须拆的 4 信号：① 上下文/工具爆炸互相干扰；② 角色视角隔离（如编写 vs 独立审查）；③ 权限与模型成本隔离；④ 用 SubAgent 隔离海量中间日志只回传精炼结论。模型变强、信息折损或延迟超标时应合并。'],
          ['4 大协同模式', 'Coordinator/Supervisor 协调者（Claude Code 风格，全局强但主节点是单点且需文件锁/Worktree 防写冲突）、Pipeline 流水线、DAG 拓扑排序分层并发调度、去中心化自组织（难控慎用）。'],
          ['通信原则', '主子 Agent 间传结构化摘要或共享 State 引用，绝不把整坨原始对话全量互相拷贝导致上下文膨胀。'],
          ['路由纠偏与冲突仲裁', '路由走「规则强匹配 → 小模型快筛 → 大模型兜底」，低置信度澄清或转人工，支持子 Agent 拒答回退重路由；结论冲突按「工具客观证据 > 规则断言 > 独立裁决 Agent > 人工介入」裁定。'],
        ],
        [
          ['单 Agent 加多 Skill 也能并行，为什么还需要 Multi-Agent？什么时候该把三四个 Agent 合并成一个？', ['字节跳动', '科大讯飞', '大疆', '小红书']],
          ['Claude Code 协调者模式优势、单点局限、文件冲突解法，以及与自组织模式的区别？', ['长鑫存储']],
          ['Multi-Agent 通信机制、DAG 拓扑并行调度、SubAgent 如何设计？', ['哔哩哔哩', '蚂蚁集团', '小红书', '美团']],
          ['Router 意图分错怎么办？多 Agent 结论打架听谁的？', ['京东', '小米', '大疆', '小红书']],
        ]
      ),
      makeUnit(
        'agent-arch',
        'agent',
        '11.4',
        '长程状态机（LangGraph）、断点续跑与人工介入（HITL）',
        'P0',
        '高频',
        ['蚂蚁集团', '小红书', 'CVTE', '水滴', '大疆', '阿里巴巴', '虎牙', '科大讯飞'],
        '耗时数分钟的长程 Agent 任务若遇到进程崩溃重启、高危操作需要人工确认（HITL）、或用户像在 Codex 中那样中途插话打断再继续，底层状态机与持久化怎么设计？',
        [
          ['状态机与持久化 Checkpoint', 'LangGraph 以 State + Node + Conditional Edge 建模；每步完成将 Checkpoint（thread_id、节点指针、State、精简历史、已执行工具幂等键）落盘 PG/MySQL（不可光靠易失 Redis）。'],
          ['HITL 挂起与恢复底层', '高危节点触发 interrupt → 写 Checkpoint 且任务态置 WAITING_APPROVAL → 释放工作线程绝不死等 → 推前端审批卡片 → 用户确认后凭 thread_id 加载快照注入结果续跑（配超时取消状态机）。'],
          ['重启防重副作用', '恢复按单 Step 粒度，重放前先查工具幂等表——已成功的写操作直接复用缓存结果，绝不二次扣费。'],
          ['中途打断与续跑（Codex 风格）', '维护会话取消信号（CancellationToken / Redis 中断标记）→ 用户插话立刻中止当前 LLM 流与未开始工具 → 落盘已完成 Checkpoint → 追加新指令从断点重规划。'],
        ],
        [
          ['LangGraph 节点/边/状态与断点续跑原理？Checkpoint 存什么、光靠 Redis 能实现可靠恢复吗？', ['蚂蚁集团', 'CVTE', '绿盟', '大疆']],
          ['Agent 人工确认（HITL）如何在循环中挂起等待？人点击确认后底层做了什么？', ['小红书', '水滴', '阿里巴巴', '科大讯飞']],
          ['类似 Codex 的 Agent 被用户中途打断如何立即中断并支持继续？进程重启如何避免重复执行副作用工具？', ['虎牙', '阿里巴巴', '科大讯飞']],
        ]
      ),
    ],
  },
  {
    id: 'rag',
    battlefield: 'agent',
    index: 12,
    title: 'RAG 工程落地（切分/检索/重排）',
    subtitle: '文档解析与分块、多租户与版本更新、混合召回与 Rerank、漏斗排障',
    linkedRecordDomains: ['RAG工程落地（切分/检索/重排）'],
    baselineCount: 94,
    priority: 'P0',
    units: [
      makeUnit(
        'rag',
        'agent',
        '12.1',
        '文档解析、智能分块（Chunking）与知识库版本/权限治理',
        'P0',
        '极高频',
        ['美团', '京东', '小红书', '阿里巴巴', '小米', '顺丰', '哔哩哔哩', '得物'],
        '为什么简单的固定字数切分在线上一定翻车？面对 PDF 表格图片、跨段适用条件、百万级多租户权限以及制度频繁更新的新旧冲突，生产级知识库入库与更新怎么设计？',
        [
          ['离线解析与多模态清洗', 'PDF 需版面分析保持双栏顺序与表格 Markdown 化；扫描件/图表用 OCR + VLM 生成语义描述一并入库。'],
          ['高质量分块与跨段保留', '固定窗口 + Overlap 仅兜底；优先按标题树/语义边界切分 + 父子文档索引（小块精准召回、返回父块保完整上下文）+ 每个 Chunk 注入标题路径与前置适用条件元数据。'],
          ['多租户权限前置过滤', '把 tenant_id/dept/acl 写入向量库标量字段做 Pre-filtering；绝不可先全局搜 Top 10 再按权限过滤（易滤成 0 条）。'],
          ['高频更新与版本治理', '内容 Hash + doc_version 做 Chunk 级增量更新并立即逻辑失效/删旧 Chunk 防旧制度污染；换 Embedding 模型采用双索引灰度并行。'],
        ],
        [
          ['主流分块策略、Overlap 作用、纯固定窗口问题？按标题切分如何保留跨段适用条件？PDF/图片怎么处理？', ['小红书', '美团', '阿里巴巴', '顺丰', '哔哩哔哩']],
          ['文档更新了旧 Chunk 怎么处理？如何保证召回最新知识防新旧冲突？切换向量模型怎么办？', ['京东', '美团', '小米', '水滴', '九方智投']],
          ['百万文档+多租户权限怎么与语义召回结合？为什么不能先召回再过滤？', ['阿里巴巴', '得物', '美团']],
        ]
      ),
      makeUnit(
        'rag',
        'agent',
        '12.2',
        'Query 改写、多路混合召回（BM25 + 向量）与 Rerank 精排',
        'P0',
        '极高频',
        ['美团', '京东', '阿里巴巴', '大疆', '小米', '蚂蚁集团', '汇川技术', '佰聆数据'],
        '用户问题含糊或带精确编号/术语时，纯向量检索为什么不准？如何串联「Query 改写 → BM25 + 向量混合召回 → RRF 融合去重 → Rerank 精排」，并平衡首字延迟？',
        [
          ['检索前预处理', '多轮指代消解、多视角改写、HyDE、结构化过滤条件提取（如商家编号 + 菜品名）。'],
          ['混合检索必然性', 'BM25 擅长精确专有名词、错误码、ID 与代码符号；Dense Embedding（BGE/M3E + HNSW 图索引）擅长同义表达与语义泛化，两者互补。'],
          ['多路融合与去重', '分数不同量纲首选 RRF（倒数排名融合 1/(k+rank)）免调参，或归一化加权；粗召回高分重复块用内容指纹/MMR 去重保多样性。'],
          ['Rerank 精排与延迟取舍', 'Cross-Encoder 精算 Query-Doc 交互从 Top 30 排到 Top 5；首字延迟硬预算紧时，对高置信精确命中或简单 FAQ 动态跳过 Rerank。'],
          ['Agentic RAG 与向量库选型', 'Agentic RAG 支持自主多跳查询与证据不足补检索；向量库原型用 FAISS，生产选 Qdrant/Milvus，已有 PG 生态直接 pgvector。'],
        ],
        [
          ['BM25 和向量检索的区别与各自优势场景？两者如何融合（RRF vs 归一化）？', ['京东', '大疆', '小米', '佰聆数据']],
          ['粗召回 TopK 分数高但内容大量重复怎么去重？Rerank 方案与延迟权衡？', ['阿里巴巴', '美团']],
          ['HNSW 等检索算法、FAISS vs Qdrant vs pgvector 选型？Agentic RAG 与传统 RAG 区别？', ['蚂蚁集团', '佰聆数据', '绿盟']],
        ]
      ),
      makeUnit(
        'rag',
        'agent',
        '12.3',
        'RAG 排障漏斗定位、评测指标与幻觉溯源',
        'P0',
        '高频',
        ['美团', '阿里巴巴', '大疆', '小红书', '小天才', '蚂蚁集团', '京东'],
        '线上反馈「RAG 答错了」，如何用分步漏斗快速区分是召回问题、重排问题、Prompt 截断问题还是生成幻觉？如何量化评测并把准确率从 60% 拉升到 90%？',
        [
          ['5 步漏斗排障法', '① 原文档入库干净吗 → ② 正确 Chunk 在粗召回 Top 50 吗（不在=切分/召回/权限问题）→ ③ 在粗召回但不在精排 Top 5（=Rerank/融合问题）→ ④ 在精排但没进最终 Prompt（=Token 截断/拼接 Bug）→ ⑤ 在 Prompt 里但答偏（=生成幻觉）。'],
          ['分层量化指标', '检索层看 Recall@K、MRR、NDCG；生成层看 Faithfulness（忠实度）、Answer Relevance（RAGAS），单独开关改写/Rerank 归因贡献。'],
          ['工程治幻觉 4 板斧', '检索为空或低分显式拒答（告知缺少依据）；强制段落引用编号 [1] + 后置溯源校验；图文/多源冲突按权威度与时间戳裁决；严控 Temperature + 业务规则断言。'],
        ],
        [
          ['RAG 答错了怎么排查？如何区分召回问题、Rerank 问题还是生成问题？', ['大疆', '小天才', '美团', '九方智投']],
          ['正确文档进召回列表却没进 Prompt、引用链接对但结论原文不支持，怎么定位？', ['美团']],
          ['RAG 效果从 60% 提到 90%，评测集和指标怎么定？降低幻觉的工程方案有哪些？', ['小红书', '阿里巴巴', '小米']],
        ]
      ),
    ],
  },
  {
    id: 'memory-context',
    battlefield: 'agent',
    index: 13,
    title: 'Memory 与上下文工程',
    subtitle: '超长上下文外置压缩、KV/Prompt Cache 命中率、三层记忆与冲突更新',
    linkedRecordDomains: ['Memory与上下文工程'],
    baselineCount: 91,
    priority: 'P0',
    units: [
      makeUnit(
        'memory-context',
        'agent',
        '13.1',
        '上下文工程（Context Engineering）与超长上下文压缩',
        'P0',
        '极高频',
        ['百度', '小红书', '米哈游', '阿里巴巴', '字节跳动', '蚂蚁集团', '华为', '美团', 'CVTE'],
        '为什么大模型上下文窗口不是越大越好？当几十轮对话叠加单次 500K 超大工具输出把窗口撑爆时，如何设计「外置卸载 + 分层压缩 + Prompt Cache 友好」的上下文治理架构？',
        [
          ['窗口不是越大越好', '超长窗口引发 Lost in the Middle 注意力衰减、无关噪音干扰推理、TTFT 延迟与 Token 账单飙升。'],
          ['单次 500K 超大工具输出解法', '严禁硬塞上下文，也不能直接扔给 200K 小模型！Runtime 通用拦截：超阈值（如 8KB）自动落盘临时文件，上下文仅回传结构摘要 + 文件路径 + 分页/grep/投影读取工具，或小模型分片 Map-Reduce。'],
          ['多轮历史压缩 4 层策略', '70%~80% 水位触发 → 优先裁剪过期原始工具报文但保留关键结论与失败教训（防重复踩坑）→ 结构化摘要钉死用户初始目标与硬约束（防忘原需求）→ 原文持久化落库按需召回实现“准无损”（压缩任务交小模型降本）。'],
          ['与 Prompt Cache / KV Cache 协同', '前缀缓存依赖 Token 字节级一致！System Prompt 禁止插动态时间戳，平时只做 Append-Only，采用阶段性整段压缩而非每轮微改旧历史，最大化缓存命中率。'],
        ],
        [
          ['上下文窗口越大越好吗？长对话和几十次工具调用撑爆上下文怎么触发和压缩？', ['字节跳动', '小红书', '美团', '阿里巴巴']],
          ['单次工具返回 500K 但模型和压缩小模型都只有 200K 窗口怎么办？', ['米哈游', 'CVTE']],
          ['删掉历史工具调用怎么避免丢失思考链路重犯错？怎么防压缩后忘记用户最初需求？', ['百度', '小红书']],
          ['上下文压缩和 Prompt Cache / KV Cache 命中率是什么关系？Codex / Claude Code 怎么做？', ['百度', '华为', '字节跳动', '网易']],
        ]
      ),
      makeUnit(
        'memory-context',
        'agent',
        '13.2',
        'Agent 分层记忆体系（短期 / 会话 / 长期记忆）与冲突更新',
        'P0',
        '高频',
        ['百度', '阿里巴巴', '小红书', '蚂蚁集团', '哔哩哔哩', '华为'],
        'Context、短期记忆、长期记忆和 RAG 分别解决什么问题？如何设计一套跨会话记忆系统，当用户说「我离职了」时，把之前存的「爱吃老公司附近某餐厅」精准召回并更新？',
        [
          ['4 概念清晰边界', 'Context 是当前推理工作台；短期/会话记忆（Redis/DB）保当前 Thread 连贯；长期记忆（结构化画像 + 向量库 + Markdown 记忆文件）存跨会话个性化偏好与经验；RAG 存共享客观知识库。'],
          ['长期记忆 4 步闭环', '① 对话结束小模型异步抽取高价值事实/偏好；② 入库前向量召回 + 实体标签捞出旧记忆，由 LLM 判 ADD/UPDATE/INVALIDATE/NOOP（“离职”触发对依赖原公司地点的旧偏好失效/降权）；③ 分层存储+衰减遗忘；④ 按相关性+时效性+重要性召回注入。'],
          ['企业垂直业务边界', '个人通用 Agent 的自动全量记忆沉淀不可直接照搬企业业务，须做多租户隔离、敏感脱敏与错误记忆审核回滚。'],
        ],
        [
          ['Context、短期记忆、长期记忆、RAG 的区别与三层存储选型？', ['百度', '阿里巴巴', '蚂蚁集团', '小红书', '哔哩哔哩']],
          ['记忆如何抽取、跨会话加载，以及「用户离职后更新旧公司附近餐厅偏好」怎么做？', ['百度', '小红书', '字节跳动']],
          ['为什么个人通用 Agent 的记忆/自动沉淀 Skill 机制不能直接照搬到企业垂直业务？', ['CVTE']],
        ]
      ),
    ],
  },
  {
    id: 'tool-mcp',
    battlefield: 'agent',
    index: 14,
    title: 'Tool Use、MCP、Skill 与 Ontology',
    subtitle: '六大核心概念辨析、百级工具按需加载、写操作幂等与硬权限防线',
    linkedRecordDomains: ['Tool Use与MCP协议'],
    baselineCount: 88,
    priority: 'P0',
    units: [
      makeUnit(
        'tool-mcp',
        'agent',
        '14.1',
        'Function Calling、MCP、Skill、CLI、A2A 与 Ontology 全景辨析',
        'P0',
        '2026 最前沿',
        ['字节跳动', '阿里巴巴', 'Shopee', '小红书', '米哈游', '蚂蚁集团', '网易', '金山', '滴滴'],
        '请讲清 Function Calling、MCP、Skill、CLI、A2A 和 Ontology 六个概念的本质区别与适用边界：为什么有了 MCP 还要 Skill，什么场景下 CLI 或 Ontology 反而更胜一筹？',
        [
          ['Function Calling', '大模型底层工具调用能力（注入 JSON Schema，模型输出 tool_calls，真实代码永远在宿主 Runtime 执行，绝不在大模型侧）。'],
          ['MCP（Model Context Protocol）', '统一 Agent ↔ 外部工具/数据源的连接协议，底层 JSON-RPC 2.0，传输支持 Stdio 与 Streamable HTTP/SSE，实现动态发现 tools/list 与企业 API 网关复用。'],
          ['Skill（领域 SOP 与渐进式知识包）', '由 SKILL.md（流程、约束、指南）+ 脚本 + references/ 参考资料组成，采用渐进式披露（先看简介、命中再读全文与参考）；MCP 管“连什么原子工具”，Skill 管“按行规怎么干好一类事”。'],
          ['CLI vs MCP', 'Coding Agent 中 CLI 复用现成命令生态、可管道组合、零前置 Schema 上下文占用；MCP 适合跨语言强类型标准化与企业统一鉴权共享。'],
          ['A2A 与 Ontology', 'A2A 管跨系统 Agent↔Agent 协作通信；Ontology（领域本体）抽象企业统一业务实体、关系约束与合法 Action，比暴露零散表/API 更防理解错和越权。'],
        ],
        [
          ['Function Calling 原理及工具到底在哪里执行？MCP 底层协议（JSON-RPC 2.0）与传输方式？', ['腾讯', '安恒信息', '蚂蚁集团', '网易']],
          ['Function Calling、MCP、Skill、CLI、A2A、Ontology 的区别与适用场景？', ['字节跳动', '阿里巴巴', 'Shopee', '米哈游', '美团']],
          ['Skill 包含哪些部分？为什么把参考资料拆到 references/？MCP 和 Skill 里的脚本有何区别？', ['字节跳动', '小米']],
        ]
      ),
      makeUnit(
        'tool-mcp',
        'agent',
        '14.2',
        '百级工具动态路由、并发容错与权限/幂等硬防线',
        'P0',
        '极高频',
        ['Shopee', '字节跳动', '小红书', '哔哩哔哩', '蚂蚁集团', '阿里巴巴', '京东', 'CVTE'],
        '当系统接入 100~200 个 MCP 工具和 Skill 时，如何防上下文溢出和选错工具？如果工具调用超时、参数错、部分失败或涉及写/资金操作，Runtime 层怎么做好硬权限控制、幂等与兜底？',
        [
          ['百级工具动态按需加载', '绝不全量塞 Prompt！内存中维护元数据索引，首轮只暴露最少 2 个元工具（search_tools 检索 + invoke_tool / 动态注入 Schema），辅以工具域分层与互斥清晰描述消歧义。'],
          ['调用容错与并行保序', '参数 Schema 错误由 Runtime 拦截并把报错回灌模型自修；多工具并行按 tool_call_id 保序汇总，部分失败局部降级不整批崩；只读/幂等工具指数退避重试 + 熔断。'],
          ['写操作超时不确定结果', '必须带业务幂等键 idempotency_key，超时后先调只读查询接口确认真实状态，再决定是否安全重试，严禁盲目重发。'],
          ['Runtime 硬权限防线', '绝不靠 Prompt 约束权限！Pre-tool 拦截器只信后端 Session 真实调用方身份（绝不信 LLM 填的 user_id）；高危操作强制 HITL 人工审批；代码进沙箱；Post-tool 做输出脱敏与审计。'],
        ],
        [
          ['100~200 个工具/MCP/Skill 怎么动态按需加载防上下文溢出？最少需要几个元工具？', ['哔哩哔哩', 'Shopee', '字节跳动', '小红书']],
          ['工具调用失败、超时、参数错、写操作超时不知成功与否怎么兜底？并行调用如何保序与处理部分失败？', ['京东', '蚂蚁集团', 'CVTE', '阿里巴巴']],
          ['如何做工具权限硬把控（Pre-tool vs Post-tool）？工具只对部分用户开放怎么防越权？', ['Shopee', '蚂蚁集团', '小天才', '哔哩哔哩']],
        ]
      ),
    ],
  },
  {
    id: 'prompt-llm',
    battlefield: 'agent',
    index: 15,
    title: 'Prompt 工程、结构化输出与推理基础',
    subtitle: 'JSON Schema 约束、采样参数、Prompt 注入安全与 Transformer/KV Cache',
    linkedRecordDomains: ['Prompt工程与结构化输出', '其他通用技术'],
    baselineCount: 31,
    priority: 'P1',
    units: [
      makeUnit(
        'prompt-llm',
        'agent',
        '15.1',
        '结构化输出（JSON Schema）、采样参数、安全防护与底层原理',
        'P1',
        '高频',
        ['阿里巴巴', '字节跳动', '腾讯', '京东', '蚂蚁集团', '小米', '科大讯飞', '亚信'],
        '生产环境如何把大模型 JSON 结构化输出成功率提到 99.9%？Temperature/Top-P、CoT、KV Cache 以及 Prompt 注入防护该如何落地？',
        [
          ['结构化输出 4 层保障', '原生 Structured Outputs / 约束解码 + Few-Shot 示例 + 代码容错清洗/Pydantic 校验失败回灌重试；核心认知：JSON Schema 能防格式类型错，防不了业务语义幻觉（语义靠确定性断言兜底）；流式 JSON 需增量解析器。'],
          ['采样参数与 CoT 权衡', 'Temperature 缩放 Logits，工具调用/抽取设 0~0.2 降随机性；Top-P 核采样截断长尾；CoT 提复杂推理但增 Token 与首字延迟，简单分类不开。'],
          ['Prompt 注入与分级护栏', '系统指令与外部不可信数据严格分隔；安全护栏走快慢分级——规则 + 轻量 BERT 分类器低延迟拦 90%，疑难越狱走专用 Guard 大模型深判。'],
          ['面试顺带高频考的 4 个底层原理', 'Transformer Attention 除以 sqrt(d_k) 防梯度消失；LayerNorm 对特征维归一化；RoPE 旋转位置编码兼顾相对位置与长文本外推；KV Cache 缓存历史 K/V 将自回归复杂度从 O(N²) 降至 O(N)，遇 EOS 终止；MoE 稀疏激活与 LoRA 低秩微调。'],
        ],
        [
          ['如何保证大模型输出严格合法 JSON？JSON Schema 能降低哪些错、不能降低哪些错？流式 JSON 有何问题？', ['人马文化', '蚂蚁集团', '字节跳动', '科大讯飞']],
          ['Temperature、Top-P 底层作用与工具调用配置？CoT 一定更好吗？', ['阿里巴巴', '蚂蚁集团', '白龙马云行', '佰聆数据']],
          ['Prompt 注入与内部信息防泄漏怎么做？Guard 模型 vs BERT 怎么选？', ['京东', '亚信', '小红书']],
          ['Transformer 为什么除以 sqrt(d_k)、LayerNorm 维度、RoPE 优势、KV Cache 原理与 EOS 结束机制？', ['腾讯', '小米', '阿里巴巴', '字节跳动']],
        ]
      ),
    ],
  },
  {
    id: 'agent-eng',
    battlefield: 'agent',
    index: 16,
    title: 'Agent 工程化、稳定性、评测与 AI Coding',
    subtitle: 'Eval 与 LLM-as-a-Judge、高并发网关与背压降本、企业级 AI Coding 验收',
    linkedRecordDomains: ['Agent工程化与稳定性评测'],
    baselineCount: 151,
    priority: 'P0',
    units: [
      makeUnit(
        'agent-eng',
        'agent',
        '16.1',
        'Agent 评测体系（Eval）、全链路观测（Trace）与 Badcase 闭环',
        'P0',
        '极高频',
        ['阿里巴巴', '字节跳动', '小红书', '京东', '百度', '蚂蚁集团', 'CVTE', '虎牙'],
        '改了一版 Prompt、Skill 或升级了底座模型，怎么科学证明线上效果真的提升了？请完整讲清「评测集构建 + 分步/端到端评测 + LLM-as-a-Judge 校准 + 全链路 Trace + Badcase 回流」闭环。',
        [
          ['为什么传统单测不够', 'AI 输出存在随机性与语义多样性，需用 Eval 对同一 Case 多次运行评估 Pass@1（上线单次可用率）与稳定性方差。'],
          ['评测集构建与防过拟合', '绝不只盯几个线上 Badcase，须组合「线上真实流量分层抽样 + 核心黄金回归集 + 边界对抗集」。'],
          ['分步评测与 LLM-as-a-Judge 校准', '拆成意图/召回/选工具/参数各步独立打分快速定位短板；用裁判模型须配细粒度 Rubric 扣分标准、交换位置消偏见，并定期与人工金标集算一致率校准裁判可信度。'],
          ['Trace 埋点与 Badcase 闭环', '统一 trace_id 串起规划、检索、LLM 调用（输入/输出/Token/TTFT/版本）与工具耗时 → A/B 验证业务解决率与 ROI → Badcase 归因后回流进回归评测集。'],
        ],
        [
          ['怎么比较两版 Prompt 或 Skill 的好坏？如何构建客观评测集防过拟合？', ['字节跳动', '小红书', '京东', '虎牙']],
          ['LLM-as-a-Judge 怎么定打分维度、怎么校验裁判模型本身可信度？如何应对模型输出随机性？', ['小红书', '阿里巴巴', 'CVTE']],
          ['Agent 效果不达预期或模型升级后结果退化，如何通过 Trace 排查定位并形成 Badcase 闭环？', ['百度', '阿里巴巴', '蚂蚁集团', '字节跳动', 'CVTE']],
        ]
      ),
      makeUnit(
        'agent-eng',
        'agent',
        '16.2',
        '高并发 LLM 网关、Token 降本与流式背压',
        'P0',
        '高频',
        ['阿里巴巴', '字节跳动', '小红书', '大疆', '网易', '蛮啾网络'],
        '高 QPS 下大模型 API 账单暴涨、触发 429 限流、或下游慢消费者把网关内存打爆时，如何用「模型分层路由 + 三层缓存 + Provider 熔断降级 + 有界背压队列 + KV Cache 亲和调度」扛住线上生产流量？',
        [
          ['降本与控延迟 4 招', '高低阶模型分流（分类/压缩/简单任务用小模型或蒸馏自部署模型）；三层缓存（精确缓存 → 语义缓存 → Prompt Prefix / KV Cache）；上下文裁剪与工具按需加载；监控单任务 Token ROI。'],
          ['429 限流与多 Provider 降级', '调用侧信号量/令牌桶限流 + 429 指数退避；统一 Provider 抽象层按超时/错误率熔断切备用模型，并用 Eval 量化降级质量损耗。'],
          ['SSE 背压与 KV Cache 亲和路由', '会话级有界缓冲队列防慢消费者 OOM，资源告急优先拒新连接与清理积压慢消费者；推理节点本地存着会话 KV Cache，需按前缀哈希亲和路由，不可像无状态 HTTP 随意迁移。'],
        ],
        [
          ['如何降低 Token 消耗成本？三层缓存怎么设计？高 QPS 闭源 API vs 开源自部署/蒸馏怎么权衡？', ['阿里巴巴', '小红书', '字节跳动', '蛮啾网络']],
          ['遇模型 429 限流如何处理？LLM Provider 统一接口和降级策略怎么设计、怎么验证生效？', ['网易', '大疆']],
          ['SSE 面对慢消费者怎么做背压？为什么大模型流量不能随意迁移（KV Cache 亲和性）？', ['阿里巴巴']],
        ]
      ),
      makeUnit(
        'agent-eng',
        'agent',
        '16.3',
        '企业级 AI Coding 规范、Code Review 验收与工程师核心壁垒',
        'P0',
        '2026 必考开放题',
        ['字节跳动', '滴滴', '美团', '小红书', '快手', '网易', '华为', '度小满', '携程', 'CVTE'],
        '既然大家都会用 Claude Code / Codex 做 Vibe Coding，企业级 AI Coding 和个人 Demo 差在哪？AI 写的代码单测全绿了怎么用半小时验收，以及工程师真正不可替代的核心价值是什么？',
        [
          ['Vibe Coding vs 企业级 AI Coding', '企业讲究可理解、可评审、可回滚、可演进：先用 SDD 写清 Spec.md（目标、边界、显式非目标防过度设计）→ 在 CLAUDE.md 固化架构/安全规则 → 用 Hooks + Lint + 类型检查 + CI 硬门禁防规范漂移与“屎山”堆积。'],
          ['半小时验收全绿 AI 代码 5 必查', '① 并发安全/幂等/事务一致性（AI 最常漏）；② 权限越权与安全注入；③ 外部超时异常兜底；④ 测试是否“顺着错代码写的伪测试”或过度 Mock；⑤ Diff 是否偷偷破坏存量逻辑。'],
          ['工程师不可替代的 4 大壁垒', '复杂业务抽象与需求边界定义；系统架构权衡与资损兜底担当；极端故障根因定位（警惕 AI 盲目迎合用户错误判断）；构建驾驭 AI 的 Harness 与评测闭环。'],
        ],
        [
          ['Vibe Coding 和企业级 AI Coding 核心差异？Spec.md、CLAUDE.md、Hooks 各自管什么，如何防“屎山”堆积？', ['蛮啾网络', '网易', 'CVTE', '阳光保险', '科大讯飞']],
          ['AI 生成接口和全绿单测，只有半小时评审优先看什么？如何判断测试充分且可合并？', ['科大讯飞', '网易', '快手', '度小满']],
          ['小白也能用 AI 搭出带 RAG/记忆的 Demo，科班/工程师不可替代的核心优势到底是什么？', ['小红书', '滴滴', '快手', '九方智投']],
        ]
      ),
    ],
  },

  // ==================== PART C: 高频场景设计与手撕算法 ====================
  {
    id: 'practice-suite',
    battlefield: 'practice',
    index: 17,
    title: '高频场景设计与手撕实战',
    subtitle: 'Top 12 系统 & Agent 架构场景模板 + Top 25 工程手写与算法题型',
    linkedRecordDomains: ['其他通用技术'],
    baselineCount: 235,
    priority: 'P0',
    units: [
      makeUnit(
        'practice-suite',
        'practice',
        'C.1',
        '高频系统 & Agent 场景设计 Top 12 模板（153 题浓缩）',
        'P0',
        '二三面必考',
        ['字节跳动', '阿里巴巴', '蚂蚁集团', '得物', '小红书', '虎牙', '美团', '网易', '大疆'],
        '面对开放式高并发系统设计或企业级 Agent 架构题，如何用「明确约束 → 主链路架构 → 核心难点拆解 → 幂等/降级/兜底 → 观测演进」五段式模板一次讲透？',
        [
          ['秒杀/预约 & 延迟调度', '秒杀防超卖：网关限流 + Redis Lua 原子一人一单/预扣 + MQ 异步落 DB（唯一索引+stock>=1 兜底）+ 写失败回补；1w QPS 可取消延迟任务：时间轮/ZSet 分片索引 + 状态表取消墓碑 + 多实例乐观锁抢占。'],
          ['海量数据与权限 RAG', '亿级去重用 Bitmap/布隆/哈希分片；千万级 Excel 流式解析 + 批插 + Checkpoint 续导；百万文档多租户 RAG 用标量 ACL 元数据前置过滤（角色变动改用户角色组而非改文档）。'],
          ['超大文件分析与故障诊断 Agent', '1GB 文件禁止喂全文，落对象存储配沙箱 Python/DuckDB 工具探 Schema 写聚合脚本出图；12 步/60s 排障 Agent 用并行只读工具（指标/日志/变更/知识库）输出带原始证据链报告。'],
          ['AI 自动修 Bug、HITL 与流式打断', '报错自修提 MR 闭环必配沙箱复现单测 + CI 硬门禁 + 人工 Review 合入；HITL 保存 Checkpoint 释放线程、转人工走 WebSocket；流式断连靠 Redis Stream 续拉，中途打断用 AbortSignal 中止并从断点重规划。'],
          ['事件乱序、无损迁移与大房间广播', '乱序点赞靠单调序列号/时间戳状态机防旧覆新；老系统迁移走双写 + 离线/实时双向对账 + 灰度切流秒级回滚；大房间广播靠无状态网关水平扩容 + Pub/Sub 扇出。'],
        ],
        [
          ['高并发秒杀/预约（100 名额 1000 请求防超卖、防重、取消恢复与写库失败回补）', ['得物', '小红书', '虎牙', '蛮啾网络', 'TP-LINK联洲']],
          ['高 QPS（1w/s）可取消延迟执行任务模块（时间索引、取消状态、多实例防重）', ['字节跳动']],
          ['亿级 URL/QQ 去重 & 千万级 Excel 极速导入防压垮库与重启续传', ['金山', '爱学习']],
          ['百万文档 + 多租户权限 RAG 系统 & 给 Agent 1GB 文件分析出图', ['阿里巴巴', '得物', '蚂蚁集团']],
          ['支付/线上故障诊断 Agent（12 步 / 60s）& 报错自动修复提 MR 闭环系统', ['蚂蚁集团', '科大讯飞', '网易', '360']],
          ['高危操作 HITL 审批、智能客服转人工队列 & 流式断连/中途打断恢复（Codex 风格）', ['小红书', '大疆', '虎牙', '汇川技术']],
          ['乱序重复点赞事件流、MySQL→ES 最终一致、老系统无损灰度迁移与直播间点赞/广播', ['得物', '小红书', '蛮啾网络', 'Momenta', '字节跳动']],
        ]
      ),
      makeUnit(
        'practice-suite',
        'practice',
        'C.2',
        '高频手撕算法与工程代码 Top 25 矩阵（82 题浓缩）',
        'P0',
        '一面必考',
        ['字节跳动', '小红书', '华为', '美团', '阿里巴巴', '京东', '携程', '快手', '腾讯'],
        '近 90 天后端与 Agent 面试中，哪些工程手写题（LRU/限流器/执行器）和经典算法母题（滑窗/链表/快排/二分/DFS/DP）出现频率最高，各自有哪些必准备的 Follow-up 追问？',
        [
          ['工程手写黑马（极高频！）', '手撕 LRU Cache（O(1) HashMap+双向链表，必答热点 Key 并发分桶锁追问）、线程安全滑动窗口限流器、带取消的按 Key 执行器、可重入分布式锁伪代码、EventBus（on/off/emit）。'],
          ['滑窗与双指针（全库第 1 高频）', '无重复字符的最长子串（LC 3，含输出全部最长子串变体）、最小覆盖子串（LC 76）、三数/四数之和及最接近预算三件商品、原地去重。'],
          ['链表与排序二分堆', 'K 个一组翻转链表（LC 25）、合并 K 个升序链表（小根堆）、链表判环（快慢指针数学证明：快走 3 步可能跳过）、手写三路快排、二分找首尾位置、开方根保留 5 位小数、Top K、合并区间。'],
          ['树/图/回溯/DP/SQL', '二叉树最大深度/平衡判断/先序还原、岛屿数量 DFS、前缀树 Trie、组合总和、括号生成、移除 K 位数字（单调栈）、LC 53 最大子数组和、LIS、前缀和+哈希（和为 0 子数组）；SQL 树形目录 path 优化与多表 GROUP BY。'],
        ],
        [
          ['工程手写：LRU Cache（含热点 Key 分桶追问）、线程安全滑动窗口限流器、带取消的按 Key 执行器、EventBus', ['小红书', '字节跳动', '美团', '京东', '作业帮']],
          ['滑窗双指针：无重复字符的最长子串（LC 3 及输出全部子串）、最小覆盖子串、三数/四数之和、最接近预算三数', ['字节跳动', '华为', '阿里巴巴', '快手', '作业帮']],
          ['链表：K 个一组反转、合并 K 个升序链表（小根堆）、判断链表有环（数学证明）、删除倒数第 N 个 / 重复节点 I & II', ['字节跳动', '美团', '小红书', '迅雷', 'CVTE']],
          ['排序二分堆：手写三路快排、求开方根保留 5 位小数、二分首尾位置、Top K、合并区间', ['字节跳动', '哔哩哔哩', '携程', '小红书', '阿里巴巴']],
          ['树图回溯 DP & SQL：岛屿数量、前缀树、括号生成/匹配、移除 K 位数字、最大子数组和、LIS、和为 0 子数组、树形目录 SQL', ['华为', '字节跳动', '携程', '阿里巴巴', '世纪鲲鹏']],
        ]
      ),
    ],
  },
];

export const ALL_MASTER_UNITS: MasterUnit[] = MASTER_GUIDE_DOMAINS.flatMap((d) => d.units);

export function findMasterUnit(unitId: string): MasterUnit | undefined {
  return ALL_MASTER_UNITS.find((u) => u.id === unitId);
}

export interface MasterGuideStats {
  totalUnits: number;
  doneUnits: number;
  readingUnits: number;
  unreadUnits: number;
  totalQuestions: number;
  checkedQuestions: number;
  overallPercent: number;
  byBattlefield: Record<MasterBattlefield, { total: number; done: number; reading: number }>;
}

export function computeMasterGuideStats(
  progressMap: Record<string, MasterUnitProgress>
): MasterGuideStats {
  const byBattlefield: Record<MasterBattlefield, { total: number; done: number; reading: number }> = {
    backend: { total: 0, done: 0, reading: 0 },
    agent: { total: 0, done: 0, reading: 0 },
    practice: { total: 0, done: 0, reading: 0 },
  };
  let doneUnits = 0;
  let readingUnits = 0;
  let totalQuestions = 0;
  let checkedQuestions = 0;

  for (const unit of ALL_MASTER_UNITS) {
    byBattlefield[unit.battlefield].total += 1;
    totalQuestions += unit.questions.length;
    const prog = progressMap[unit.id];
    const status = prog?.status || 'unread';
    if (status === 'done') {
      doneUnits += 1;
      byBattlefield[unit.battlefield].done += 1;
      checkedQuestions +=
        prog && prog.checkedQuestionIds.length > 0
          ? Math.min(unit.questions.length, prog.checkedQuestionIds.length)
          : unit.questions.length;
    } else if (status === 'reading') {
      readingUnits += 1;
      byBattlefield[unit.battlefield].reading += 1;
      checkedQuestions += Math.min(unit.questions.length, prog?.checkedQuestionIds.length || 0);
    } else {
      checkedQuestions += Math.min(unit.questions.length, prog?.checkedQuestionIds.length || 0);
    }
  }

  const totalUnits = ALL_MASTER_UNITS.length;
  const unreadUnits = Math.max(0, totalUnits - doneUnits - readingUnits);
  const overallPercent =
    totalQuestions > 0 ? Math.min(100, Math.round((checkedQuestions / totalQuestions) * 100)) : 0;

  return {
    totalUnits,
    doneUnits,
    readingUnits,
    unreadUnits,
    totalQuestions,
    checkedQuestions,
    overallPercent,
    byBattlefield,
  };
}

export function renderMasterGuideMarkdown(
  progressMap: Record<string, MasterUnitProgress>
): string {
  const stats = computeMasterGuideStats(progressMap);
  const lines: string[] = [
    '# 近 90 天后端与 AI Agent 高频八股母题总纲（含学习进度）',
    '',
    `> **当前总体进度**：已掌握 **${stats.doneUnits} / ${stats.totalUnits}** 个单元（学习中 ${stats.readingUnits} 个）｜真题自测完成 **${stats.checkedQuestions} / ${stats.totalQuestions}** 项（${stats.overallPercent}%）｜导出时间：${new Date().toISOString().slice(0, 16).replace('T', ' ')}`,
    '',
  ];

  const sections: Array<{ key: MasterBattlefield; title: string }> = [
    { key: 'backend', title: 'PART A：后端与 Java 核心工程' },
    { key: 'agent', title: 'PART B：AI Agent 与大模型应用工程' },
    { key: 'practice', title: 'PART C：高频场景设计与手撕实战' },
  ];

  for (const sec of sections) {
    lines.push(`---`, '', `# ${sec.title}`, '');
    const domains = MASTER_GUIDE_DOMAINS.filter((d) => d.battlefield === sec.key);
    for (const domain of domains) {
      lines.push(`## 领域 ${domain.index}：${domain.title}（参考频次 ${domain.baselineCount} 题）`, '');
      for (const unit of domain.units) {
        const prog = progressMap[unit.id];
        const statusTag =
          prog?.status === 'done'
            ? '[已掌握]'
            : prog?.status === 'reading'
              ? '[学习中]'
              : '[未学习]';
        const checkedSet = new Set(prog?.checkedQuestionIds || []);
        lines.push(`### 单元 ${unit.code}：${unit.title} ${statusTag}`, '');
        lines.push(`- **热度**：${unit.heatLabel}（${unit.priority}） ｜ **常考公司**：${unit.companies.join('、')}`);
        lines.push(`- **核心母题**：${unit.masterQuestion}`, '');
        lines.push('**破题因果骨架**：');
        unit.backbone.forEach((step, idx) => {
          lines.push(`${idx + 1}. **${step.title}**：${step.detail}`);
        });
        lines.push('', '**高频真题自测清单**：');
        for (const q of unit.questions) {
          const isChecked = prog?.status === 'done' || checkedSet.has(q.id);
          lines.push(`- [${isChecked ? 'x' : ' '}] ${q.text}（${q.companies.join('/')}）`);
        }
        if (prog?.note && prog.note.trim()) {
          lines.push('', `> **个人笔记**：${prog.note.trim().replace(/\n/g, '\n> ')}`);
        }
        lines.push('');
      }
    }
  }

  return lines.join('\n');
}
