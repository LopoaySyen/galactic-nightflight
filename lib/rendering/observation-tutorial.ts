export const tutorialStorageKey='galactic-nightflight-tutorial-v1';
export const observationTutorialSteps=[
  {title:'欢迎登上银河夜航',body:'先熟悉方向、位置和时间，再去找一颗星。随时可跳过，也能从问号按钮重新打开。',target:null,panel:null},
  {title:'先决定朝哪里看',body:'在“朝向”中选择银河中心或外围。拖动天幕转向，双指捏合或滚动鼠标滚轮缩放。',target:'[data-guide="directions"]',panel:'direction'},
  {title:'再决定站在哪里',body:'在“位置”中选择内银河，看看熟悉的星座会怎样变化。切换地点会重置模拟时间。',target:'[data-guide="positions"]',panel:'location'},
  {title:'让银河中心始终在前方',body:'锁定后，移动或播放时镜头仍朝向银心。选择其他方向或定位天体即可解除锁定。',target:'[data-guide="centre-lock"]',panel:'direction'},
  {title:'让时间开始流动',body:'用播放键启停时间，双箭头切换方向。点击时间读数调整播放速度。',target:'[data-guide="time"]',panel:null},
  {title:'调整你的夜空',body:'在“观测”中切换裸眼、暗适应和相机。打开“环境”，还可以比较晴空与薄雾。',target:'[data-guide="response"]',panel:'view'},
  {title:'找到名字背后的星光',body:'搜索“天狼星”或输入 HIP 32349，再点星标收藏。也可以直接点选天幕中的实测恒星。',target:'[data-guide="search"]',panel:null},
] as const;
export function shouldShowObservationTutorial(storage:Pick<Storage,'getItem'>):boolean {try{return storage.getItem(tutorialStorageKey)!=='seen';}catch{return true;}}
export function rememberObservationTutorial(storage:Pick<Storage,'setItem'>):void {try{storage.setItem(tutorialStorageKey,'seen');}catch{/* Browser storage can be unavailable; the tutorial remains usable. */}}
