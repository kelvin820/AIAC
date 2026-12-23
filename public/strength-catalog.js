// The beginner catalogue: the only moves the daily coach may recommend. Slugs match public/exercises.json, except
// moves marked own, which AIAC wrote because the data has no beginner version. All of them
// have a demonstration in strength-motion.js. Cues are written for AIAC, not taken from MoveKit.
export const EQUIPMENT = {
  dumbbell:{label:'啞鈴'}, kettlebell:{label:'壺鈴'}, band:{label:'彈力帶'}, chair:{label:'穩固的椅子或矮桌'}, bench:{label:'訓練椅'},
  cable:{label:'滑輪機'}, machine:{label:'固定式機械（腿推、推胸、肩推）'},
};
export const PRESETS = {
  bodyweight:{label:'徒手', equipment:['chair']}, dumbbell:{label:'徒手＋啞鈴', equipment:['dumbbell', 'chair']}, home:{label:'加上彈力帶', equipment:['dumbbell', 'band', 'chair']},
  gym:{label:'健身房', equipment:['dumbbell', 'kettlebell', 'band', 'chair', 'bench', 'cable', 'machine']},
};
export const SLOTS = {lower:'下肢', push:'推', pull:'拉', core:'核心與背側', mobility:'活動度', extra:'輔助'};
export const TYPES = {squat:'深蹲', hinge:'髖鉸鏈', horizontal:'水平', vertical:'垂直', core:'核心', mobility:'活動度', arms:'手臂', shoulders:'肩部'};
export const MUSCLES = {Adductors:'大腿內側', Back:'背部', Biceps:'二頭肌', Calves:'小腿', Chest:'胸部', Core:'核心', Forearms:'前臂', Glutes:'臀部', Hamstrings:'大腿後側', 'Lower Back':'下背部', Neck:'頸部', Quadriceps:'大腿前側', Shoulders:'肩部', Tibialis:'脛前肌', Trapezius:'斜方肌', Triceps:'三頭肌'};
// unit: reps = both sides together, side = each side, seconds = hold time.
export const UNITS = {reps:'下', side:'下／側', seconds:'秒'};

const move = (name, slot, type, need, cues, mistakes, options = {}) => ({name, slot, type, need, cues, mistakes, target:[8, 12], unit:'reps', ...options});
export const CATALOG = {
  // Lower: squat
  'bodyweight-squat':move('徒手深蹲', 'lower', 'squat', [], ['雙腳與肩同寬，腳尖微微朝外', '髖部往後往下坐，膝蓋跟著腳尖方向', '踩穩全腳掌站起，自然呼吸'], ['腳跟離地', '膝蓋往內夾'], {easier:'bodyweight-box-squat', harder:'dumbbell-goblet-squat'}),
  'bodyweight-box-squat':move('椅子深蹲', 'lower', 'squat', ['chair'], ['椅子靠牆放穩，站在椅子前', '慢慢往後坐，臀部輕碰椅面', '踩穩雙腳站起，不要用彈的'], ['直接跌坐下去', '起身時膝蓋往內夾'], {light:true, harder:'bodyweight-squat'}),
  'dumbbell-goblet-squat':move('高腳杯深蹲', 'lower', 'squat', ['dumbbell'], ['雙手把啞鈴直立抱在胸前，手肘靠近身體', '往下坐，胸口保持朝前', '踩穩全腳掌站起'], ['啞鈴離開身體，上身被往前拉', '腳跟離地'], {weight:true, easier:'bodyweight-squat'}),
  'kettlebell-goblet-squat':move('壺鈴高腳杯深蹲', 'lower', 'squat', ['kettlebell'], ['雙手握住把手兩側，壺鈴貼近胸口', '往下坐，手肘在膝蓋內側', '踩穩全腳掌站起'], ['壺鈴離開身體', '膝蓋往內夾'], {weight:true, easier:'bodyweight-squat'}),
  'bodyweight-reverse-lunge':move('後跨弓箭步', 'lower', 'squat', [], ['一腳往後跨，前腳踩穩', '身體垂直往下，後膝靠近地面', '前腳推地回到站姿，左右交替'], ['步幅太小，前腳跟離地', '身體左右晃動；可先扶牆'], {unit:'side', target:[6, 10], easier:'bodyweight-box-squat'}),
  'dumbbell-goblet-reverse-lunge':move('高腳杯後跨弓箭步', 'lower', 'squat', ['dumbbell'], ['雙手把啞鈴抱在胸前', '一腳往後跨，身體垂直往下', '前腳推地站回，左右交替'], ['上身被啞鈴往前拉', '前腳跟離地'], {weight:true, unit:'side', target:[6, 10], easier:'bodyweight-reverse-lunge'}),
  'dumbbell-sumo-squat':move('啞鈴相撲深蹲', 'lower', 'squat', ['dumbbell'], ['雙腳站得比肩寬，腳尖朝外', '雙手握住一個啞鈴，垂在身體前', '膝蓋跟著腳尖方向往下坐，再踩地站起'], ['膝蓋往內夾', '用彎腰代替蹲'], {weight:true, easier:'bodyweight-squat'}),
  'machine-leg-press':move('機械腿推', 'lower', 'squat', ['machine'], ['背與臀部貼緊椅墊，雙腳與肩同寬', '慢慢屈膝到可控制的深度', '推出後膝蓋保留一點彎曲'], ['臀部離開椅墊', '膝蓋用力鎖死'], {weight:true, easier:'bodyweight-box-squat'}),
  // Lower: hinge
  'glute-bridge':move('臀橋', 'lower', 'hinge', [], ['仰躺屈膝，雙腳踩在膝蓋下方附近', '臀部用力抬起，肩到膝成一直線', '停一下，再慢慢放下'], ['用腰往上頂，過度拱背', '重心跑到腳尖'], {light:true, harder:'good-mornings'}),
  'single-leg-glute-bridge':move('單腿臀橋', 'lower', 'hinge', [], ['仰躺，一腳踩地，另一腳伸直', '踩地的那側臀部用力抬起', '骨盆保持水平，慢慢放下，做完換腳'], ['骨盆往一側掉', '用腰往上頂'], {unit:'side', target:[6, 10], easier:'glute-bridge'}),
  'good-mornings':move('徒手髖鉸鏈', 'lower', 'hinge', [], ['雙手交叉在胸前，膝蓋微彎', '臀部往後推，上身自然前傾，背打直', '感覺大腿後側繃緊後，臀部往前站直'], ['變成深蹲，膝蓋彎太多', '彎腰駝背'], {light:true, easier:'glute-bridge', harder:'dumbbell-deadlift'}),
  'dumbbell-deadlift':move('啞鈴硬舉', 'lower', 'hinge', ['dumbbell'], ['啞鈴貼近大腿，肩膀往後收', '臀部往後推，啞鈴沿著腿往下', '踩地站直，臀部收緊'], ['啞鈴離身體太遠', '彎腰駝背'], {weight:true, easier:'good-mornings'}),
  'kettlebell-romanian-deadlift':move('壺鈴羅馬尼亞硬舉', 'lower', 'hinge', ['kettlebell'], ['雙手握壺鈴站直，膝蓋微彎', '臀部往後推，壺鈴貼近腿部往下', '大腿後側繃緊就站回來'], ['一直往下找地板而駝背', '膝蓋越彎越多'], {weight:true, easier:'good-mornings'}),
  'band-romanian-deadlift':move('彈力帶羅馬尼亞硬舉', 'lower', 'hinge', ['band'], ['雙腳踩住彈力帶，雙手握兩端', '臀部往後推，背保持打直', '踩地站直，對抗彈力帶'], ['腳沒踩穩，彈力帶滑出', '彎腰駝背'], {easier:'good-mornings'}),
  // Push: horizontal
  'bodyweight-knee-push-ups':move('跪姿伏地挺身', 'push', 'horizontal', [], ['雙手比肩略寬，膝蓋著地', '從頭到膝保持一直線', '胸口靠近地面，再推回'], ['臀部翹起或腰部下塌', '手肘往兩側完全打開'], {target:[6, 12], easier:'incline-push-up', harder:'push-up'}),
  'incline-push-up':move('上斜伏地挺身', 'push', 'horizontal', ['chair'], ['雙手撐在不會滑動的椅子或桌邊', '身體從頭到腳成一直線', '胸口靠近支撐面，再推回'], ['支撐面會滑動', '腰部下塌'], {target:[6, 12], harder:'bodyweight-knee-push-ups'}),
  'push-up':move('伏地挺身', 'push', 'horizontal', [], ['雙手比肩略寬，身體成一直線', '整個人一起往下，胸口靠近地面', '推回時腹部保持用力'], ['腰部先塌下去', '只做上半段'], {target:[5, 12], advanced:true, easier:'bodyweight-knee-push-ups'}),
  'floor-press':move('啞鈴地板臥推', 'push', 'horizontal', ['dumbbell'], ['仰躺屈膝，啞鈴在胸部兩側', '往上推到手臂伸直', '慢慢放下，上臂輕觸地面'], ['手腕往後折', '上臂重重撞地'], {weight:true, easier:'incline-push-up'}),
  'dumbbell-bench-press':move('啞鈴臥推', 'push', 'horizontal', ['dumbbell', 'bench'], ['雙腳踩穩，肩胛往後收', '啞鈴往上推，在胸口上方靠近', '慢慢放下到胸部兩側'], ['手肘完全打開到與肩同高', '臀部離開椅面'], {weight:true, easier:'floor-press'}),
  'machine-chest-press':move('機械推胸', 'push', 'horizontal', ['machine'], ['調整座椅，讓把手在胸口高度', '背貼椅墊往前推', '慢慢回到起點，不要讓配重撞擊'], ['肩膀往前聳起', '回程太快'], {weight:true, easier:'incline-push-up'}),
  // Push: vertical
  'dumbbell-seated-overhead-press':move('坐姿啞鈴肩推', 'push', 'vertical', ['dumbbell', 'chair'], ['坐穩，背打直，啞鈴在肩膀兩側', '往上推到手臂伸直', '慢慢放回肩膀高度'], ['腰部往後拱', '啞鈴往前跑'], {weight:true, easier:'floor-press', harder:'standing-dumbbell-overhead-press'}),
  'standing-dumbbell-overhead-press':move('站姿啞鈴肩推', 'push', 'vertical', ['dumbbell'], ['雙腳與髖同寬，腹部與臀部收緊', '啞鈴從肩膀往上推', '慢慢放回肩膀高度'], ['身體往後仰', '用膝蓋彈起借力'], {weight:true, easier:'floor-press'}),
  'dumbbell-single-arm-neutral-overhead-press':move('單臂啞鈴肩推', 'push', 'vertical', ['dumbbell'], ['啞鈴在肩膀旁，掌心朝向頭部', '腹部收緊，往上推到手臂伸直', '慢慢放回肩膀，做完換手'], ['身體往另一側倒', '腰部往後拱'], {weight:true, unit:'side', target:[6, 10], easier:'incline-push-up'}),
  'band-overhead-press':move('彈力帶肩推', 'push', 'vertical', ['band'], ['雙腳踩住彈力帶，雙手握到肩膀高度', '往上推到手臂伸直', '慢慢回到肩膀，控制彈力帶'], ['腰部往後拱', '腳沒踩穩彈力帶'], {easier:'incline-push-up'}),
  'single-arm-kettlebell-military-press-to-side':move('單手壺鈴肩推', 'push', 'vertical', ['kettlebell'], ['壺鈴靠在前臂外側，手腕打直', '腹部收緊，往上推到手臂伸直', '慢慢放回肩膀，做完換手'], ['身體往另一側倒', '手腕往後折'], {weight:true, unit:'side', target:[6, 10], easier:'incline-push-up'}),
  'selectorized-overhead-press-machine':move('機械肩推', 'push', 'vertical', ['machine'], ['調整座椅，把手在肩膀高度', '背貼椅墊往上推', '慢慢回到起點'], ['聳肩', '腰部離開椅墊'], {weight:true, easier:'incline-push-up'}),
  // Pull: horizontal
  'dumbbell-row-bilateral':move('俯身啞鈴划船', 'pull', 'horizontal', ['dumbbell'], ['臀部往後推，上身前傾，背打直', '手肘往後拉，啞鈴靠近下肋', '慢慢放下，上身保持不動'], ['用身體上下甩動借力', '駝背'], {weight:true, easier:'prone-y-t-raises'}),
  'dumbbell-single-arm-row':move('單臂啞鈴划船', 'pull', 'horizontal', ['dumbbell', 'chair'], ['一手撐在穩固的椅子上，背打直', '另一手把啞鈴拉向腰側', '慢慢放下到手臂伸直，做完換手'], ['身體跟著扭轉', '椅子會滑動'], {weight:true, unit:'side', easier:'prone-y-t-raises'}),
  'dumbbell-rear-delt-fly':move('俯身啞鈴反向飛鳥', 'pull', 'horizontal', ['dumbbell'], ['臀部往後推，上身前傾，背打直', '手肘微彎，手臂往兩側打開', '抬到與肩同高，慢慢放下；用輕重量'], ['用身體甩動借力', '聳肩'], {weight:true, easier:'prone-y-t-raises'}),
  'kettlebell-single-arm-row':move('單手壺鈴划船', 'pull', 'horizontal', ['kettlebell'], ['一手撐在大腿上，上身前傾', '另一手把壺鈴拉向腰側', '慢慢放下，做完換手'], ['身體跟著扭轉', '用聳肩代替拉'], {weight:true, unit:'side', target:[8, 12], easier:'prone-y-t-raises'}),
  'band-row':move('坐姿彈力帶划船', 'pull', 'horizontal', ['band'], ['坐在地上，彈力帶繞過腳掌', '背打直，把手拉向肚臍兩側', '肩胛往後夾，再慢慢放回'], ['上身前後擺動', '彈力帶沒卡穩腳掌'], {easier:'prone-y-t-raises'}),
  'machine-seated-cable-row':move('坐姿滑輪划船', 'pull', 'horizontal', ['cable'], ['膝蓋微彎坐穩，背打直', '把手拉向肚臍', '慢慢放回，肩膀不要被拉走'], ['上身大幅後仰', '聳肩'], {weight:true, easier:'prone-y-t-raises'}),
  'prone-y-t-raises':move('俯臥 Y 字上舉', 'pull', 'horizontal', [], ['趴著，雙手往前上方伸成 Y 字，拇指朝上', '肩胛往下往後，手臂抬離地面', '停一下，再慢慢放下'], ['聳肩', '抬頭看前方'], {target:[8, 12]}),
  // Pull without equipment: only recommended when there is nothing to pull on (S2)
  'prone-t-raise':move('俯臥 T 字上舉', 'pull', 'horizontal', [], ['趴著，雙手往兩側打開成 T 字，拇指朝上', '肩胛往中間夾，手臂抬離地面', '停一下，再慢慢放下'], ['聳肩', '抬頭看前方'], {own:true, noKitOnly:true, target:[8, 12], easier:'prone-w-pull'}),
  'prone-w-pull':move('俯臥 W 字下拉', 'pull', 'vertical', [], ['趴著，胸口微微離地，雙手往前伸', '手肘往身體兩側拉，手臂成 W 字', '肩胛夾緊停一下，再慢慢往前伸'], ['聳肩', '胸口抬太高擠壓腰部'], {own:true, noKitOnly:true, target:[8, 12], harder:'reverse-snow-angel'}),
  // Pull: vertical
  'lat-pulldown':move('高位下拉', 'pull', 'vertical', ['cable'], ['大腿固定好，雙手比肩略寬握桿', '肩膀先往下沉，再把桿拉向上胸', '慢慢放回到手臂伸直'], ['身體大幅後仰借力', '把桿拉到頸後'], {weight:true, easier:'band-kneeling-pulldown'}),
  'band-kneeling-pulldown':move('跪姿彈力帶下拉', 'pull', 'vertical', ['band'], ['彈力帶固定在上方牢固處，先試拉確認', '跪姿，手肘往身體兩側下拉', '慢慢放回到手臂伸直'], ['固定點不牢', '用腰部後仰借力'], {easier:'prone-y-t-raises'}),
  'reverse-snow-angel':move('反向雪天使', 'pull', 'vertical', [], ['趴著，手臂伸直往前，微微離地', '手臂貼著地面上方，往兩側畫大弧到臀部旁', '沿原路慢慢畫回前方，手全程不碰地'], ['手臂掉到地上', '聳肩或抬頭'], {own:true, noKitOnly:true, target:[6, 10], easier:'prone-w-pull'}),
  // Core and posterior chain
  supermans:move('超人式', 'core', 'core', [], ['趴著，雙手往前伸', '手臂與雙腿同時微微抬離地面', '停一下，再慢慢放下'], ['抬太高擠壓腰部', '用甩的'], {easier:'bird-dog'}),
  'bird-dog':move('鳥狗式', 'core', 'core', [], ['四足跪姿，手在肩下、膝在髖下', '伸出對側的手和腳到與身體同高', '停一下收回，左右交替'], ['骨盆歪斜', '腰部下塌'], {unit:'side', target:[6, 10], easier:'dead-bug'}),
  'dead-bug':move('死蟲式', 'core', 'core', [], ['仰躺，雙手朝上，膝蓋彎成直角', '下背貼地，慢慢伸出對側手腳', '收回，左右交替'], ['下背離開地面', '憋氣'], {unit:'side', target:[6, 10], harder:'front-plank'}),
  'front-plank':move('棒式', 'core', 'core', [], ['手肘在肩膀正下方', '頭、背、臀、腿成一直線', '腹部與臀部收緊，自然呼吸'], ['臀部翹高或下塌', '憋氣'], {unit:'seconds', target:[20, 30], easier:'dead-bug'}),
  // Mobility: used on low-recovery days
  'cat-camel':move('貓牛式', 'mobility', 'mobility', [], ['四足跪姿，慢慢拱背再放鬆', '跟著呼吸，不追求幅度'], ['動作太快'], {target:[6, 10]}),
  'thread-the-needle':move('穿針引線', 'mobility', 'mobility', [], ['四足跪姿，一手從身體下方穿過', '肩膀靠近地面，停一個呼吸再回來'], ['硬壓頸部'], {unit:'side', target:[4, 8]}),
  'half-kneeling-hip-flexor-rock':move('半跪姿髖屈肌伸展', 'mobility', 'mobility', [], ['單膝跪地，臀部收緊', '身體往前移，感覺後腳髖部前側伸展'], ['腰部往後拱'], {unit:'side', target:[6, 10]}),
  'arm-circles-front-back':move('手臂繞環', 'mobility', 'mobility', [], ['站直，手臂慢慢畫大圈', '往前與往後都做'], ['聳肩'], {target:[8, 12]}),
  'prone-press-up-spinal-extension':move('俯臥撐起伸展', 'mobility', 'mobility', [], ['趴著，雙手放在肩膀旁', '慢慢撐起上身，骨盆留在地面'], ['撐到腰部不舒服'], {target:[5, 8]}),
  // Extra: in the library only, never part of the daily four
  'dumbbell-curl':move('啞鈴彎舉', 'extra', 'arms', ['dumbbell'], ['手肘靠近身體固定', '把啞鈴彎向肩膀', '慢慢放下到手臂伸直'], ['身體前後擺動', '手肘往前跑'], {weight:true}),
  'dumbbell-lateral-raise':move('啞鈴側平舉', 'extra', 'shoulders', ['dumbbell'], ['手肘微彎，手臂往兩側抬起', '抬到肩膀高度就好', '慢慢放下'], ['聳肩', '重量太重而甩動'], {weight:true}),
};
// Muscles as classified by MoveKit (CC BY 4.0); tests keep them equal to exercises.json. Own moves are classified by AIAC.
const WORK = {
  'bodyweight-squat':'Glutes,Quadriceps', 'bodyweight-box-squat':'Glutes,Quadriceps', 'dumbbell-goblet-squat':'Glutes,Quadriceps', 'kettlebell-goblet-squat':'Quadriceps', 'bodyweight-reverse-lunge':'Glutes,Quadriceps', 'machine-leg-press':'Glutes,Quadriceps', 'dumbbell-goblet-reverse-lunge':'Glutes,Quadriceps', 'dumbbell-sumo-squat':'Glutes,Quadriceps', 'single-leg-glute-bridge':'Glutes',
  'glute-bridge':'Glutes', 'good-mornings':'Glutes,Hamstrings', 'dumbbell-deadlift':'Hamstrings,Glutes', 'kettlebell-romanian-deadlift':'Glutes,Hamstrings', 'band-romanian-deadlift':'Glutes,Hamstrings',
  'bodyweight-knee-push-ups':'Chest', 'incline-push-up':'Chest', 'push-up':'Chest', 'floor-press':'Chest,Triceps', 'dumbbell-bench-press':'Chest', 'machine-chest-press':'Chest',
  'dumbbell-seated-overhead-press':'Shoulders', 'standing-dumbbell-overhead-press':'Shoulders', 'band-overhead-press':'Shoulders', 'dumbbell-single-arm-neutral-overhead-press':'Shoulders', 'single-arm-kettlebell-military-press-to-side':'Shoulders', 'selectorized-overhead-press-machine':'Shoulders',
  'dumbbell-row-bilateral':'Trapezius,Back', 'kettlebell-single-arm-row':'Back', 'dumbbell-single-arm-row':'Back', 'dumbbell-rear-delt-fly':'Shoulders', 'band-row':'Back', 'machine-seated-cable-row':'Back', 'prone-y-t-raises':'Trapezius,Shoulders', 'lat-pulldown':'Back', 'band-kneeling-pulldown':'Back',
  'prone-t-raise':'Trapezius,Shoulders', 'prone-w-pull':'Back,Trapezius', 'reverse-snow-angel':'Back,Trapezius,Shoulders',
  supermans:'Lower Back', 'bird-dog':'Core,Lower Back', 'dead-bug':'Core', 'front-plank':'Core', 'cat-camel':'Lower Back,Core', 'thread-the-needle':'Back', 'half-kneeling-hip-flexor-rock':'Quadriceps', 'arm-circles-front-back':'Shoulders', 'prone-press-up-spinal-extension':'Lower Back',
  'dumbbell-curl':'Biceps', 'dumbbell-lateral-raise':'Shoulders',
};
for (const [id, muscles] of Object.entries(WORK)) CATALOG[id].work = muscles.split(',');
export const getMove = id => Object.hasOwn(CATALOG, id) ? CATALOG[id] : null;
export const targetText = m => `${m.target[0]}–${m.target[1]} ${UNITS[m.unit]}`;
// A training bench also works as the sturdy seat.
export const owned = equipment => new Set([...(equipment ?? []), ...(equipment?.includes('bench') ? ['chair'] : [])]);
export const canDo = (id, equipment) => { const have = owned(equipment); return CATALOG[id].need.every(item => have.has(item)); };
// Equipment that gives a pull real resistance.
export const PULL_KIT = ['dumbbell', 'kettlebell', 'band', 'cable'];
// Whether the coach may suggest it: doable, and not a stand-in for equipment the user has.
export const suits = (id, equipment) => canDo(id, equipment) && !(CATALOG[id].noKitOnly && PULL_KIT.some(item => equipment?.includes(item)));
