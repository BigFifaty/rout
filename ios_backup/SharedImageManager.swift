//
//  SharedImageManager.swift
//  Rout
//
//  Native module to access images saved in App Group shared container
//

import Foundation
import React

@objc(SharedImageManager)
class SharedImageManager: NSObject, RCTBridgeModule {
    
    private let appGroupIdentifier = "group.com.fifty.rout"
    private let sharedImagesDirectory = "SharedImages"
    
    @objc
    static func moduleName() -> String! {
        return "SharedImageManager"
    }
    
    @objc
    static func requiresMainQueueSetup() -> Bool {
        return true
    }
    
    // Get the file path for a shared image by ID
    @objc
    func getSharedImagePath(_ imageId: String, resolver: @escaping RCTPromiseResolveBlock, rejecter: @escaping RCTPromiseRejectBlock) {
        guard let containerURL = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroupIdentifier) else {
            rejecter("NO_CONTAINER", "Failed to access App Group container", nil)
            return
        }
        
        let sharedImagesURL = containerURL.appendingPathComponent(sharedImagesDirectory)
        let imageURL = sharedImagesURL.appendingPathComponent("\(imageId).jpg")
        
        // Check if file exists
        if FileManager.default.fileExists(atPath: imageURL.path) {
            resolver(imageURL.path)
        } else {
            rejecter("FILE_NOT_FOUND", "Image file not found for ID: \(imageId)", nil)
        }
    }
    
    // Delete a shared image by ID
    @objc
    func deleteSharedImage(_ imageId: String, resolver: @escaping RCTPromiseResolveBlock, rejecter: @escaping RCTPromiseRejectBlock) {
        guard let containerURL = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroupIdentifier) else {
            rejecter("NO_CONTAINER", "Failed to access App Group container", nil)
            return
        }
        
        let sharedImagesURL = containerURL.appendingPathComponent(sharedImagesDirectory)
        let imageURL = sharedImagesURL.appendingPathComponent("\(imageId).jpg")
        
        do {
            try FileManager.default.removeItem(at: imageURL)
            resolver(true)
        } catch {
            rejecter("DELETE_FAILED", "Failed to delete image: \(error.localizedDescription)", nil)
        }
    }
}

