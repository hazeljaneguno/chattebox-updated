import mongoose from 'mongoose';
const { Schema } = mongoose;
const schema = new Schema({
 author: {type: Schema.Types.ObjectId, ref:'User', required:true, index:true},
 page: {type: Schema.Types.ObjectId, ref:'SocialPage', default:null},
 text: {type:String, maxlength:1200, default:''},
 background: {type:Number, min:0, max:4294967295, default:4279793650},
 mediaType: {type:String, enum:['text','image','video'], required:true},
 mediaUrl: {type:String, default:''},
 privacy: {type:String, enum:['public','friends','private'], default:'friends'},
 expiresAt: {type:Date, required:true, index:true},
}, {timestamps:true});
export default mongoose.model('Story',schema);
export const StoryView = mongoose.model('StoryView',new Schema({story:{type:Schema.Types.ObjectId,required:true}, viewer:{type:Schema.Types.ObjectId,ref:'User',required:true}, reaction:{type:String,default:null}}, {timestamps:true}).index({story:1,viewer:1},{unique:true}));
