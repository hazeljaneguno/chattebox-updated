import { Router } from 'express';
import mongoose from 'mongoose';
import multer from 'multer';
import crypto from 'node:crypto';
import Story,{StoryView} from '../models/Story.js';
import Friendship from '../models/Friendship.js';
import Conversation from '../models/Conversation.js';
import {SocialPage} from '../models/SocialDirectory.js';
import {requireAuth} from '../middleware/requireAuth.js';
import {saveAttachment,serveAttachment} from '../services/attachmentStorage.js';
const router=Router();
router.use(requireAuth,(_req,res,next)=>{res.set('Cache-Control','private, no-store');next();});
const wrap=fn=>async(req,res,next)=>{try{await fn(req,res,next);}catch(e){next(e);}};
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:10*1024*1024,files:1,fields:6}});
const types={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','video/mp4':'mp4','video/webm':'webm'};
async function visible(req){
 const uid=req.user._id;
 const [friends,blocks]=await Promise.all([Friendship.find({participants:uid,status:'accepted'}).lean(),Conversation.find({participants:uid,status:'blocked'}).lean()]);
 const others=rows=>rows.flatMap(r=>r.participants.filter(id=>String(id)!==String(uid)));
 return {expiresAt:{$gt:new Date()},author:{$nin:others(blocks)},$or:[{author:uid},{privacy:'public'},{privacy:'friends',author:{$in:others(friends)}}]};
}
const populate=q=>q.populate('author','username profilePicture').populate('page','name');
const serialize=(story,uid)=>({...story,id:String(story._id),mine:String(story.author?._id??story.author)===String(uid),imageUrl:story.mediaType==='image'?story.mediaUrl:'',createdAt:new Date(story.createdAt).getTime()});
router.get('/',wrap(async(req,res)=>{const stories=await populate(Story.find(await visible(req))).sort({createdAt:-1}).limit(100).lean();res.json({stories:stories.map(s=>serialize(s,req.user._id))});}));
router.get('/me',wrap(async(req,res)=>res.json({stories:await populate(Story.find({author:req.user._id,expiresAt:{$gt:new Date()}})).sort({createdAt:-1}).limit(100).lean()})));
router.get('/archive',wrap(async(req,res)=>res.json({stories:await populate(Story.find({author:req.user._id,expiresAt:{$lte:new Date()}})).sort({createdAt:-1}).limit(100).lean()})));
router.post('/',upload.single('file'),wrap(async(req,res)=>{
 const {text='',privacy='friends',pageId,details}=req.body||{};
 let background=4279793650;
 if(details){try{background=JSON.parse(details).background??background;}catch{return res.sendStatus(400);}}
 if(!Number.isInteger(background)||background<0||background>4294967295)return res.sendStatus(400);
 if(typeof text!=='string'||text.length>1200||!['public','friends','private'].includes(privacy)||(!text.trim()&&!req.file))return res.sendStatus(400);
 if(pageId&&(!mongoose.isObjectIdOrHexString(pageId)||!await SocialPage.exists({_id:pageId,owner:req.user._id})))return res.sendStatus(403);
 const id=new mongoose.Types.ObjectId();
 let mediaType='text',mediaUrl='';
 if(req.file){const ext=types[req.file.mimetype];if(!ext)return res.sendStatus(415); mediaType=req.file.mimetype.split('/')[0];const filename=crypto.randomUUID()+'.'+ext;await saveAttachment(filename,req.file,{privateStory:true});mediaUrl=`/api/stories/${id}/media/${filename}`;}
 const story=await Story.create({_id:id,author:req.user._id,page:pageId||null,text:text.trim(),privacy,background,mediaType,mediaUrl,expiresAt:new Date(Date.now()+86400000)});
 res.status(201).json({story});
}));
router.use('/:id',wrap(async(req,res,next)=>{
 if(!mongoose.isObjectIdOrHexString(req.params.id))return res.sendStatus(404);
 const own=await Story.findOne({_id:req.params.id,author:req.user._id});
 req.story=own||await Story.findOne({_id:req.params.id,...await visible(req)});
 if(!req.story)return res.sendStatus(404);req.storyOwner=!!own;next();
}));
router.get('/:id',wrap(async(req,res)=>res.json({story:await populate(Story.findById(req.story._id)).lean()})));
router.get('/:id/media/:filename',wrap(async(req,res,next)=>{if(req.story.mediaUrl!==`/api/stories/${req.story._id}/media/${req.params.filename}`)return res.sendStatus(404);req.privateStoryMedia=true;await serveAttachment(req,res,next);}));
router.delete('/:id',wrap(async(req,res)=>{if(!req.storyOwner)return res.sendStatus(403);await Story.deleteOne({_id:req.story._id});await StoryView.deleteMany({story:req.story._id});res.json({ok:true});}));
router.post('/:id/view',wrap(async(req,res)=>{if(!req.storyOwner)await StoryView.updateOne({story:req.story._id,viewer:req.user._id},{$setOnInsert:{reaction:null}},{upsert:true});res.json({ok:true});}));
router.put('/:id/reaction',wrap(async(req,res)=>{const reaction=req.body?.reaction;if(req.storyOwner||![null,'👍','❤️','😂','😮','🥰','😢','😡'].includes(reaction))return res.sendStatus(400);await StoryView.updateOne({story:req.story._id,viewer:req.user._id},{$set:{reaction}},{upsert:true});res.json({ok:true,reaction});}));
router.get('/:id/viewers',wrap(async(req,res)=>{if(!req.storyOwner)return res.sendStatus(403);res.json({viewers:await StoryView.find({story:req.story._id}).populate('viewer','username profilePicture').sort({createdAt:-1}).limit(200).lean()});}));
export default router;
