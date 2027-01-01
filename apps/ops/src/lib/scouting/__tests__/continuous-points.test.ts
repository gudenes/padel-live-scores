import {describe,it,expect} from 'vitest';
import {pointPlaybackWindows,nextPointPlayback,playbackSavings,withPointReplay} from '../continuous-points';
describe('continuous point playback',()=>{
 it('pads, sorts and merges overlapping points without backward jumps',()=>{
  expect(pointPlaybackWindows([{start:20,end:25},{start:10,end:19}],100)).toEqual([{start:9,end:26.5}]);
 });
 it('excludes missing, reversed and out-of-video timings and clamps edges',()=>{
  expect(pointPlaybackWindows([{start:null,end:3},{start:5,end:4},{start:101,end:104},{start:-5,end:-1},{start:0,end:5},{start:95,end:102}],100)).toEqual([{start:0,end:6.5},{start:94,end:100}]);
 });
 it('keeps playback inside points, skips gaps and stops at the end',()=>{
  const windows=[{start:10,end:20},{start:30,end:40}];
  expect(nextPointPlayback(0,windows)).toBe(10);
  expect(nextPointPlayback(15,windows)).toBeNull();
  expect(nextPointPlayback(20,windows)).toBe(30);
  expect(nextPointPlayback(40,windows)).toBe('end');
  expect(nextPointPlayback(50,[])).toBeNull();
 });
});

it('calculates savings from the union of clipped windows, at original speed',()=>{
 expect(playbackSavings([{start:-5,end:20},{start:10,end:30},{start:80,end:110}],100)).toEqual({retained:50,saved:50,percent:50});
 expect(playbackSavings([],100)).toBeNull();
 expect(playbackSavings([{start:0,end:20}],0)).toBeNull();
});

it('plays an explicitly selected point through a gap and resumes skipping afterwards',()=>{
 const windows=[{start:1190,end:1200},{start:1250,end:1260}];
 expect(nextPointPlayback(1208.04,windows)).toBe(1250);
 const replay=withPointReplay(windows,{start:1208.04,end:1216});
 for(const t of [1208.04,1211.04,1215.9])expect(nextPointPlayback(t,replay)).toBeNull();
 expect(nextPointPlayback(1216,replay)).toBe(1250);
 expect(nextPointPlayback(1208.04,windows)).toBe(1250);
});
it('bridges interrupted play and keeps the selected ending after the last detection',()=>{
 const windows=[{start:2670,end:2684},{start:2695,end:2696}];
 const replay=withPointReplay(windows,{start:2682.44,end:2702});
 expect(replay).toEqual([{start:2670,end:2702}]);
 expect(nextPointPlayback(2696.52,replay)).toBeNull();
 expect(nextPointPlayback(2702,replay)).toBe('end');
 expect(withPointReplay([],replay[0])).toEqual([]);
 expect(withPointReplay(windows,null)).toBe(windows);
 expect(windows[0].end).toBe(2684);
});
