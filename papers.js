export const letters = ['A', 'B', 'C', 'D'];
export const sources = {
  6: 'https://mtoutiao.xdf.cn/cet4-6/202606/15227394.html',
  12: 'https://mtoutiao.xdf.cn/cet4-6/202512/15047649.html'
};
const outlines = [
  ['06-01', ['大熊猫保护', '天赋与成功'], 'DACBCACBDB'],
  ['06-02', ['着装与社交', '古典音乐与现代音乐'], 'ADBDCADCBA'],
  ['06-03', ['外在美与内在美', '植物肉的市场前景'], 'BCDACCABDA'],
  ['12-01', ['生物节律与用药', '美国人的延迟退休'], 'ACABCACDBD'],
  ['12-02', ['青少年与垃圾食品', '儿童做梦与睡眠'], 'ADBCCDBACD'],
  ['12-03', ['米其林三星纯素餐厅', '基因检测的可靠性'], 'ABACDADCBD']
];
const fingerprints = {
  '06-01': '69e95503a253491fba797b8a98ea89a3',
  '06-02': '508e09e6e528f24b8a92f7496813da1c',
  '06-03': '012d26ed822ac245831ab3f8a8574def',
  '12-01': '65f93b4bd834d14faace3b051b727621',
  '12-02': 'd4fcf25ea6afb2469f54ac890e20e55a',
  '12-03': '1eeaff476605bc4fa2b3f05b0ddea9fb'
};
const pdfRevision = '61909165afe9728a0482aa2098d35d8b1d13a096';
export const papers = outlines.map(([id, topics, key]) => {
  const [month, set] = id.split('-');
  const name = 'cet4-2025-' + month + '-set-' + set + '.pdf';
  const paper = {
    id, month: Number(month), set: Number(set), topics, key,
    pdf: 'https://catteacher0515.github.io/cet4-download/papers/2025/' + month + '/' + name,
    readerUrl: 'https://cdn.jsdelivr.net/gh/catteacher0515/cet4-download@' + pdfRevision + '/public/papers/2025/' + month + '/' + name,
    nju: 'https://eol.nju.edu.cn/cet4/papers/2025' + month + '-' + Number(set) + '.html',
    fingerprint: fingerprints[id]
  };
  if (id === '12-01') {
    paper.alternates = { 50: 'AC' };
    paper.dispute = '第 50 题的新东方参考答案是 A，南京大学平台参考答案是 C。原文最后一段同时提到处方时考虑用药时机和进一步研究，本练习两项均计分。';
  }
  return paper;
});
