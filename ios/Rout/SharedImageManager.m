//
//  SharedImageManager.m
//  Rout
//
//  Objective-C bridge for SharedImageManager Swift module
//

#import <React/RCTBridgeModule.h>

@interface RCT_EXTERN_MODULE(SharedImageManager, NSObject)

RCT_EXTERN_METHOD(getSharedImagePath:(NSString *)imageId
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

RCT_EXTERN_METHOD(deleteSharedImage:(NSString *)imageId
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

+ (BOOL)requiresMainQueueSetup
{
  return YES;
}

@end

